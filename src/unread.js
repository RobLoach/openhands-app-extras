// Unread markers.

import { UNREAD_ATTR } from './dom.js';
import {
  away,
  CONVERSATION_CARD,
  conversationKey,
  openConversationId,
  sidebarConversations,
} from './canvas.js';
import { READ_KEY, readJson, writeJson } from './storage.js';
import { settings } from './settings.js';
import { checkMs } from './checks.js';
import { ACTIVE_STATUSES } from './statuses.js';

// How many conversations' read times are kept.
const READ_LIMIT = 500;

// Which conversations you've read, kept in localStorage so every Canvas
// window shares it: since, the newest update when the markers were switched
// on, by the server's clock, and seen, each conversation's update time when
// you last had it open. Anything updated after both is unread.
const readState = {
  load() {
    const state = readJson(READ_KEY, null);
    return typeof state?.since === 'number' && state.seen ? state : null;
  },
  // Only the conversations you opened most recently are kept.
  save(state) {
    const seen = Object.entries(state.seen);
    if (seen.length > READ_LIMIT) {
      state.seen = Object.fromEntries(
        seen.sort(([, a], [, b]) => b - a).slice(0, READ_LIMIT),
      );
    }
    writeJson(READ_KEY, state);
  },
  clear: () => writeJson(READ_KEY, null),
};

// Mark the conversations in the sidebar that changed since you last had them
// open, with a dot after their title. Their update times come from the Agent
// Server, checked as the page changes and at each check, except while
// the tab is hidden, when nobody sees the sidebar: it's checked on return.
// Each conversation's record from the Agent Server holds every LLM call's
// cost and tokens, so new cards and the open conversation while it runs are
// asked for by id, and the rest are swept at most this often, by asking for
// the most recently updated conversations, a page at a time, until they're
// no newer than at the last sweep.
const UNREAD_ALL_MS = 60000;
const SWEEP_PATH = '/api/conversations/search?sort_order=UPDATED_AT_DESC&limit=10';
// The most pages one sweep asks for, so it can't page through every
// conversation.
const SWEEP_PAGES = 10;
export const CARD_TITLE = '[data-testid="conversation-card-title"]';
// Whether a change the body observer reported was to the sidebar's cards.
const touchesCards = (records) =>
  records.some(
    ({ target, addedNodes }) =>
      !!target.closest?.(CONVERSATION_CARD) ||
      [...addedNodes].some(
        (node) => node.nodeType === Node.ELEMENT_NODE && (node.matches(CONVERSATION_CARD) || node.querySelector(CONVERSATION_CARD)),
      ),
  );

export function watchUnread(host, loadConversations, checks) {
  // Each sidebar conversation's last update, by key, in ms, when they were
  // last swept, and the newest of them then.
  const updated = new Map();
  let sweptAt = -Infinity;
  let sweptTo = -Infinity;
  // The sidebar conversations last seen running or waiting for you.
  const going = new Set();
  const note = (key, info) =>
    ACTIVE_STATUSES.has(info?.execution_status) ? going.add(key) : going.delete(key);
  // The conversation open when the markers were last drawn, and the ones you
  // left since the last check, with when: what they had then counts as read,
  // though it may not have been fetched while you were there.
  let drawnOpen;
  const left = new Map();
  // What you've read, as stored, loaded again when another window changes it.
  let state = null;
  let active = false;
  let disposed = false;

  // The open conversation is read while you're looking at it.
  const openKey = () => (away() ? null : openConversationId());
  // Records a conversation as read up to at, unless it already was; says
  // whether it changed.
  function markSeen(key, at) {
    if (state.seen[key] >= at) return false;
    state.seen[key] = at;
    return true;
  }

  function render() {
    const open = openKey();
    if (drawnOpen && drawnOpen !== open) left.set(drawnOpen, Date.now());
    drawnOpen = open;
    if (state && open && updated.has(open) && markSeen(open, updated.get(open))) {
      readState.save(state);
    }
    for (const { card, key } of sidebarConversations()) {
      const at = updated.get(key);
      const unread =
        !!state &&
        key !== open &&
        at > Math.max(state.since, state.seen[key] ?? 0);
      let dot = card.querySelector(`[${UNREAD_ATTR}]`);
      if (!unread) {
        dot?.remove();
        continue;
      }
      const title = card.querySelector(CARD_TITLE);
      if (!title) continue;
      if (!dot) {
        dot = document.createElement('span');
        dot.setAttribute(UNREAD_ATTR, '');
        dot.className = 'mr-1 size-1.5 shrink-0 rounded-full bg-contrast';
        dot.innerHTML = '<span class="sr-only">Unread</span>';
      }
      if (title.nextElementSibling !== dot) title.after(dot);
    }
  }

  async function sweep() {
    let pageId = null;
    let pages = 0;
    do {
      const query = pageId ? `&page_id=${encodeURIComponent(pageId)}` : '';
      const page = await host.agentServer.request({ path: SWEEP_PATH + query });
      if (!Array.isArray(page?.items)) throw new Error('Unexpected conversations');
      let older = false;
      for (const info of page.items) {
        const at = Date.parse(info?.updated_at);
        if (Number.isNaN(at)) continue;
        updated.set(conversationKey(info.id), at);
        note(conversationKey(info.id), info);
        if (at <= sweptTo) older = true;
      }
      // With no time to stop at, e.g. no card had one, one page does.
      pageId = older || !Number.isFinite(sweptTo) ? null : page.next_page_id;
    } while (pageId && ++pages < SWEEP_PAGES);
  }

  async function check() {
    if (!active || document.hidden) return;
    const cards = new Set(sidebarConversations().map(({ key }) => key));
    // The open conversation is asked about while it runs, so what you saw of
    // it is up to date when you leave it; otherwise the sweep finds it.
    const open = openConversationId();
    const keys = [...cards].filter(
      (key) => !updated.has(key) || (key === open && going.has(key)) || left.has(key),
    );
    const startedAt = Date.now();
    // Asking for every card counts as a sweep.
    const all = keys.length === cards.size;
    const sweepDue = !all && startedAt - sweptAt >= Math.max(UNREAD_ALL_MS, checkMs());
    if (!keys.length && !sweepDue) return;
    let failed = null;
    try {
      if (keys.length) {
        const infos = await loadConversations(keys);
        // One the Agent Server has no time for, e.g. just deleted, is known,
        // and never unread, so it isn't asked about again until the sweep.
        infos.forEach((info, index) => {
          const at = Date.parse(info?.updated_at);
          updated.set(keys[index], Number.isNaN(at) ? -Infinity : at);
          note(keys[index], info);
        });
      }
      if (sweepDue) await sweep();
      // Only a check that got through counts as a sweep.
      if (all || sweepDue) {
        for (const key of updated.keys()) if (!cards.has(key)) updated.delete(key);
        for (const key of going) if (!cards.has(key)) going.delete(key);
        sweptAt = startedAt;
        sweptTo = Math.max(...updated.values());
      }
    } catch (error) {
      // Keep the last known times; the next check retries.
      failed = error;
    }
    if (!active) return;
    // The first check after switching on counts everything so far as read.
    state ??= readState.load();
    // Not until a conversation has a time, as none can't be stored.
    const since = Math.max(...updated.values());
    if (!state && Number.isFinite(since)) {
      state = { since, seen: {} };
      readState.save(state);
    }
    if (state && left.size) {
      for (const [key, at] of left) {
        if (updated.get(key) <= at) markSeen(key, updated.get(key));
      }
      left.clear();
      readState.save(state);
    }
    render();
    // So checks wait longer while the Agent Server is down.
    if (failed) throw failed;
  }

  // Off, there are no markers to draw. Coming back to the tab sweeps again.
  const onFocus = () => {
    if (active) render();
  };
  function onVisibility() {
    if (!active) return;
    render();
    if (document.hidden) return;
    sweptAt = -Infinity;
    checks.now();
  }

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('focus', onFocus);

  return {
    check,
    polling: () => active && !document.hidden,
    refresh() {
      const on = settings.unreadMarkers && !disposed;
      if (on === active) return;
      active = on;
      if (on) {
        state = readState.load();
        sweptAt = -Infinity;
        checks.now();
        return;
      }
      readState.clear();
      state = null;
      render();
    },
    // Streaming in the chat doesn't change the sidebar, so only changes to
    // its cards, or opening another conversation, redraw the markers.
    onDomChange(records) {
      if (!active) return;
      if (records && !touchesCards(records) && openKey() === drawnOpen) return;
      render();
      checks.request();
    },
    // Another window opened a conversation, or cleared storage (key null).
    onStorage(key) {
      if ((key !== READ_KEY && key !== null) || !active) return;
      state = readState.load();
      render();
    },
    dispose() {
      disposed = true;
      active = false;
      state = null;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      render();
    },
  };
}
