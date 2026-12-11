// Keyboard shortcuts.

import { el, FOCUS_RING, OWN_ATTR, UNREAD_ATTR } from './dom.js';
import {
  CANVAS_DIALOG,
  canvasBase,
  COMPOSER,
  conversationKey,
  openConversationId,
  sidebarConversations,
  TITLE,
  TITLE_INPUT,
} from './canvas.js';
import { confirmDialog } from './dialog.js';
import { settings } from './settings.js';

// Keyboard shortcuts for what Canvas's own ⌘K command menu doesn't cover,
// and a list of them on ?. Keys typed into a field are left alone, as are
// ones Canvas already handled.
const HELP_ID = 'openhands-extras-shortcuts';
// Canvas's button down to the latest message, shown once you scroll up.
export const SCROLL_TO_BOTTOM = '[data-testid="scroll-to-bottom"]';
const shortcutFailed = (error) => console.error('Extras: a keyboard shortcut failed.', error);
// Where a conversation is in the sidebar, or -1.
const indexOf = (conversations, id) => conversations.findIndex(({ key }) => key === id);
const isApple = () => /Mac|iPhone|iPad/.test(window.navigator.platform ?? '');
const typing = (target) =>
  !!target?.closest?.(
    'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]), textarea, select, [contenteditable]:not([contenteditable="false"])',
  );

// One of Canvas's own dialogs, or this app's asking before a delete, which
// keeps keys to itself.
const canvasDialogOpen = () =>
  [...document.querySelectorAll(CANVAS_DIALOG)].some(
    (dialog) => !dialog.closest(`#${HELP_ID}`),
  );

// Opens the list of shortcuts, while Keyboard shortcuts runs.
export let showShortcuts = null;

function shortcutList() {
  const mod = isApple() ? '⌘' : 'Ctrl';
  const alt = isApple() ? '⌥' : 'Alt';
  return [
    ['?', 'Show these shortcuts'],
    ['/', 'Focus the message box'],
    [`${alt} ↑`, 'Open the previous conversation in the sidebar'],
    [`${alt} ↓`, 'Open the next conversation in the sidebar'],
    [`${alt} ⇧ ↓`, 'Open the next conversation that needs you or is unread'],
    [`${alt} J`, 'Jump to the latest message'],
    [`${alt} N`, 'Start a new chat'],
    [`${alt} ${isApple() ? '⌫' : 'Delete'}`, 'Delete the open conversation'],
    ['F2', 'Rename the open conversation'],
    [`${mod} K`, "Open Canvas's command menu, e.g. to toggle the sidebar"],
    [`${mod} Enter`, "Approve the agent's pending action, in Canvas"],
    [`${mod} ⇧ ${isApple() ? '⌫' : 'Backspace'}`, "Reject the agent's pending action, in Canvas"],
    ['Esc', 'Close this list'],
  ];
}

export function keyboardShortcuts(host) {
  let returnFocus = null;
  let closeDialog = null;
  let disposed = false;
  // Disposed, or switched off, while a request was out: it then does nothing.
  const stopped = () => disposed || !settings.keyboardShortcuts;
  // What opening the list made inert, for closing it to undo.
  let madeInert = [];
  const help = () => document.getElementById(HELP_ID);

  function closeHelp() {
    if (!help()) return;
    help().remove();
    for (const element of madeInert) element.removeAttribute('inert');
    madeInert = [];
    returnFocus?.focus?.();
    returnFocus = null;
  }

  function openHelp() {
    returnFocus = document.activeElement;
    const overlay = document.createElement('div');
    overlay.id = HELP_ID;
    overlay.setAttribute(OWN_ATTR, '');
    overlay.style.cssText =
      'position: fixed; inset: 0; z-index: 60; display: flex; align-items: center; justify-content: center; padding: 1rem; background: rgb(0 0 0 / 0.5);';
    overlay.innerHTML = `
      <div role="dialog" aria-modal="true" aria-labelledby="${HELP_ID}-title" class="w-full max-w-md rounded-xl border border-border bg-base-secondary p-6 text-contrast">
        <h2 id="${HELP_ID}-title" class="text-lg font-semibold">Keyboard shortcuts</h2>
        <dl class="mt-4 flex flex-col gap-2 text-sm"></dl>
        <button type="button" class="mt-6 cursor-pointer rounded-sm text-sm underline ${FOCUS_RING}">Close</button>
      </div>`;
    overlay.querySelector('dl').append(
      ...shortcutList().map(([keys, action]) =>
        el(
          'div',
          'flex items-baseline justify-between gap-4',
          el('dt', '', el('kbd', 'rounded-sm border border-border px-1.5 py-0.5 font-mono text-xs', keys)),
          el('dd', 'text-right text-tertiary-light', action),
        ),
      ),
    );
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) closeHelp();
    });
    const close = overlay.querySelector('button');
    close.addEventListener('click', closeHelp);
    // The rest of the page is inert while it's open, as behind the dialog.
    madeInert = [...document.body.children].filter((element) => !element.hasAttribute('inert'));
    for (const element of madeInert) element.setAttribute('inert', '');
    document.body.append(overlay);
    close.focus();
  }

  function focusComposer() {
    const input = document.querySelector(COMPOSER);
    if (!input) return;
    input.focus();
    const range = document.createRange();
    range.selectNodeContents(input);
    range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }

  // Opens a conversation by its sidebar link, which carries Canvas's backend.
  function open(url) {
    const basePath = new URL(canvasBase()).pathname;
    host.navigate(`/${(url.pathname + url.search).slice(basePath.length)}`);
  }

  // The sidebar conversation step after the open one, or the first or last
  // when none is open.
  function openNeighbour(step) {
    const conversations = sidebarConversations();
    if (!conversations.length) return;
    const index = indexOf(conversations, openConversationId());
    const next =
      conversations[index === -1 ? (step > 0 ? 0 : conversations.length - 1) : index + step];
    if (next) open(next.url);
  }

  // The next sidebar conversation after the open one, round to the top, that
  // waits for your confirmation, by the Agent Server's search, or else one
  // Unread markers marks.
  // One search at a time, as each press asks the Agent Server.
  let searching = false;
  async function openNeedingYou() {
    if (searching) return;
    const conversations = sidebarConversations();
    const index = indexOf(conversations, openConversationId());
    const after = [...conversations.slice(index + 1), ...conversations.slice(0, index + 1)].filter(
      ({ key }) => key !== openConversationId(),
    );
    if (!after.length) return;
    searching = true;
    const page = await host.agentServer
      .request({ path: '/api/conversations/search?status=waiting_for_confirmation&limit=100' })
      .catch(() => null)
      .finally(() => (searching = false));
    if (stopped()) return;
    const waiting = new Set((page?.items ?? []).map(({ id }) => conversationKey(id)));
    const next =
      after.find(({ key }) => waiting.has(key)) ??
      after.find(({ card }) => card.querySelector(`[${UNREAD_ATTR}]`));
    if (next) open(next.url);
  }

  // Asks, as Canvas does, before deleting the open conversation, then
  // deletes it and opens the next one in the sidebar, or the one before when
  // it was last, or starts a new chat when it was the only one; or says, the
  // same way, it couldn't.
  function deleteConversation() {
    const id = openConversationId();
    closeDialog = confirmDialog({
      title: 'Delete this chat?',
      description: "This can't be undone.",
      confirm: 'Yes',
      cancel: 'No',
      onAnswer(yes) {
        closeDialog = null;
        if (!yes) return;
        // A failing navigation is logged, as any shortcut's.
        deleteChat(id).catch(shortcutFailed);
      },
    });
  }

  async function deleteChat(id) {
    const conversations = sidebarConversations();
    const index = indexOf(conversations, id);
    const next = index === -1 ? null : (conversations[index + 1] ?? conversations[index - 1]);
    try {
      await host.agentServer.request({ path: `/api/conversations/${id}`, method: 'DELETE' });
    } catch {
      if (stopped()) return;
      closeDialog = confirmDialog({
        title: "Couldn't delete this chat",
        description: 'Try again in a moment.',
        cancel: 'OK',
        onAnswer: () => (closeDialog = null),
      });
      return;
    }
    if (stopped()) return;
    if (next) open(next.url);
    else host.navigate('/conversations');
  }

  // Opens Canvas's own renaming of the open conversation's title, as a
  // double-click does, with the title selected to type over. Enter saves it.
  function renameConversation() {
    document.querySelector(TITLE).dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true }));
    window.requestAnimationFrame(() => {
      const input = document.querySelector(TITLE_INPUT);
      input?.focus();
      input?.select();
    });
  }

  // Alt+↑, Alt+↓, Alt+Shift+↓, Alt+J, Alt+N, Alt+Delete and F2 work in the message box
  // too, so you can move on from a conversation as you write; the others type
  // text there.
  function actionFor(event, inField) {
    if (event.ctrlKey || event.metaKey) return null;
    // Held down, Alt+↑ and Alt+↓ step on as the key repeats.
    if (event.altKey && !event.shiftKey && event.key === 'ArrowUp') return () => openNeighbour(-1);
    if (event.altKey && !event.shiftKey && event.key === 'ArrowDown') return () => openNeighbour(1);
    // The others run once, though their repeats are still kept from Canvas.
    const action = onceActionFor(event, inField);
    return action && event.repeat ? () => {} : action;
  }

  function onceActionFor(event, inField) {
    if (event.altKey) {
      if (event.shiftKey) return event.key === 'ArrowDown' ? openNeedingYou : null;
      // A Mac's ⌥N types a dead key for ñ, and ⌥J ∆, in a field.
      if (event.code === 'KeyN' && !(inField && isApple())) return () => host.navigate('/conversations');
      const jump = document.querySelector(SCROLL_TO_BOTTOM);
      if (event.code === 'KeyJ' && jump && !(inField && isApple())) return () => jump.click();
      // A Mac's delete key is Backspace, though ⌥⌫ deletes a word in a field.
      const del = event.key === 'Delete' || (isApple() && event.key === 'Backspace' && !inField);
      if (del && openConversationId()) return deleteConversation;
      return null;
    }
    if (event.key === 'F2' && !event.shiftKey && document.querySelector(TITLE)) return renameConversation;
    if (inField) return null;
    if (event.key === '?') return openHelp;
    if (event.key === '/' && document.querySelector(COMPOSER)) return focusComposer;
    return null;
  }

  // Keys are heard before Canvas's own handlers, so the list, which is modal,
  // can keep them from Canvas while it's open.
  function onKeyDown(event) {
    if (help()) {
      event.stopPropagation();
      if (['Escape', '?', 'Tab'].includes(event.key)) event.preventDefault();
      if (event.key === 'Escape' || event.key === '?') closeHelp();
      else if (event.key === 'Tab') help().querySelector('button').focus();
      return;
    }
    if (!settings.keyboardShortcuts || event.defaultPrevented || event.isComposing) return;
    const inField = typing(event.target);
    // Other fields keep their keys, e.g. Alt+↓ opening a list.
    if (inField && !event.target.closest(COMPOSER)) return;
    const action = actionFor(event, inField);
    if (!action || canvasDialogOpen()) return;
    event.preventDefault();
    // A shortcut that fails, as it throws or rejects, says so in the console.
    new Promise((resolve) => resolve(action())).catch(shortcutFailed);
  }

  window.addEventListener('keydown', onKeyDown, true);
  showShortcuts = openHelp;
  return {
    refresh() {
      if (!settings.keyboardShortcuts) {
        closeHelp();
        closeDialog?.();
      }
    },
    dispose() {
      disposed = true;
      window.removeEventListener('keydown', onKeyDown, true);
      if (showShortcuts === openHelp) showShortcuts = null;
      closeHelp();
      closeDialog?.();
    },
  };
}
