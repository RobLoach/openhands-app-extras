// Conversations in command menu: Canvas's Ctrl/⌘K menu also finds the
// sidebar's conversations by their titles, listed after its own results, as
// its own are, and opened the same way: with ↑↓ and Enter, or a click.

import { el, OWN_ATTR, setAttribute, toggleAttr } from './dom.js';
import { openLink, sidebarConversations } from './canvas.js';
import { CARD_TITLE } from './unread.js';
import { settings } from './settings.js';

export const COMMAND_MENU = '[data-testid="command-menu"]';
export const COMMAND_SEARCH_INPUT = '#command-menu-search';
export const COMMAND_RESULTS = '#command-menu-results';
const SECTION_ID = 'openhands-extras-command-conversations';
const OPTION_PREFIX = 'command-menu-option-extras-conversation-';
// The most conversations listed.
const LIMIT = 8;

// Canvas's own option, active and not, and its icon's box.
const OPTION =
  'group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-150';
const ACTIVE = `${OPTION} bg-contrast/[0.09] text-contrast command-menu-active-option`;
const INACTIVE = `${OPTION} text-muted hover:bg-contrast/[0.05] hover:text-contrast`;
const ICON = 'flex size-9 shrink-0 items-center justify-center rounded-lg border transition-colors duration-150';
const ICON_ACTIVE = `${ICON} border-accent bg-accent/15 text-contrast`;
const ICON_INACTIVE = `${ICON} border-border bg-black/15 text-text-dim group-hover:text-contrast`;
const CHAT_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';

// The sidebar's conversations whose titles hold every word typed.
function matches(query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return sidebarConversations()
    .map((conversation) => ({
      ...conversation,
      title: conversation.card.querySelector(CARD_TITLE)?.textContent.trim() ?? '',
    }))
    .filter(({ title }) => words.every((word) => title.toLowerCase().includes(word)))
    .slice(0, LIMIT);
}

function option(conversation, onOpen, onHover) {
  const icon = el('span', ICON_INACTIVE);
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = CHAT_ICON;
  const time = conversation.card.querySelector('time')?.textContent.trim();
  const link = el(
    'a',
    INACTIVE,
    icon,
    el(
      'span',
      'min-w-0 flex-1',
      el('span', 'block truncate text-sm font-medium text-current', conversation.title),
      el('span', 'mt-0.5 block truncate text-xs text-text-dim', time ? `Conversation · ${time}` : 'Conversation'),
    ),
    el(
      'span',
      'hidden shrink-0 rounded-md border border-border px-2 py-1 command-menu-result-hint font-semibold uppercase text-text-dim sm:inline-flex',
      'Go',
    ),
  );
  link.id = `${OPTION_PREFIX}${conversation.key}`;
  link.href = conversation.url.href;
  link.setAttribute('role', 'option');
  link.setAttribute('aria-selected', 'false');
  link.addEventListener('click', (event) => {
    event.preventDefault();
    onOpen(conversation);
  });
  link.addEventListener('mousemove', () => onHover(link));
  return link;
}

export function commandMenuConversations(host) {
  // The conversations listed, by the query they were found for, and which
  // of them is active, or -1 while Canvas's own option is.
  let listed = { query: null, conversations: [], options: [] };
  let active = -1;
  // While one of ours is active, Canvas's own active option looks inactive:
  // its element, and the classes we swapped for its own and its icon's.
  let dimmed = null;
  // Canvas's own active option, by id, to give back to it.
  let canvasActive = null;

  const menu = () => document.querySelector(COMMAND_MENU);
  const input = () => menu()?.querySelector(COMMAND_SEARCH_INPUT);
  const section = () => document.getElementById(SECTION_ID);
  const canvasOptions = () =>
    [...(menu()?.querySelectorAll(`${COMMAND_RESULTS} [role="option"]`) ?? [])].filter(
      (element) => !element.closest(`#${SECTION_ID}`),
    );

  // Canvas's own active option looks as it did, unless Canvas has since
  // changed it.
  function undim() {
    if (!dimmed) return;
    const { option: canvasOption, icon } = dimmed;
    if (canvasOption.className === INACTIVE) canvasOption.className = dimmed.className;
    if (icon && icon.className === ICON_INACTIVE) icon.className = dimmed.iconClassName;
    dimmed = null;
  }

  function dim() {
    if (dimmed) return;
    const id = input()?.getAttribute('aria-activedescendant');
    const canvasOption = id && canvasOptions().find((element) => element.id === id);
    if (!canvasOption) return;
    const icon = canvasOption.querySelector(':scope > [aria-hidden="true"]');
    dimmed = { option: canvasOption, className: canvasOption.className, icon, iconClassName: icon?.className };
    canvasOption.className = INACTIVE;
    if (icon) icon.className = ICON_INACTIVE;
  }

  // Makes one of ours active, or with -1, hands it back to Canvas's own.
  function activate(index) {
    const field = input();
    // Hovering one of Canvas's own takes it back, heard only meanwhile.
    if (active === -1 && index !== -1) {
      dim();
      canvasActive = field?.getAttribute('aria-activedescendant');
      window.addEventListener('mousemove', onMouseMove, true);
    }
    if (index === -1 && active !== -1) {
      window.removeEventListener('mousemove', onMouseMove, true);
      undim();
      if (canvasActive) field?.setAttribute('aria-activedescendant', canvasActive);
      else field?.removeAttribute('aria-activedescendant');
    }
    active = index;
    listed.options.forEach((element, i) => {
      const on = i === active;
      setAttribute(element, 'class', on ? ACTIVE : INACTIVE);
      setAttribute(element.firstChild, 'class', on ? ICON_ACTIVE : ICON_INACTIVE);
      setAttribute(element, 'aria-selected', String(on));
    });
    if (active !== -1) {
      field?.setAttribute('aria-activedescendant', listed.options[active].id);
      listed.options[active].scrollIntoView?.({ block: 'nearest' });
    }
  }

  function close() {
    menu()?.querySelector('.command-menu-backdrop')?.click();
  }

  function openConversation(conversation) {
    close();
    openLink(host, conversation.url);
  }

  function clear() {
    // Nothing listed, e.g. on every chat update while the menu is closed.
    if (listed.query === null) return;
    if (active !== -1) activate(-1);
    section()?.remove();
    for (const element of menu()?.querySelectorAll(`${COMMAND_RESULTS} > [data-extras-hidden]`) ?? []) {
      element.removeAttribute('hidden');
      element.removeAttribute('data-extras-hidden');
    }
    listed = { query: null, conversations: [], options: [] };
  }

  // Lists the conversations that match what's typed, after Canvas's own
  // results, in place of its "No commands found" when there are some.
  function sync() {
    const results = settings.commandMenuConversations && menu()?.querySelector(COMMAND_RESULTS);
    if (!results) {
      clear();
      return;
    }
    const query = input()?.value ?? '';
    if (query !== listed.query) {
      if (active !== -1) activate(-1);
      const conversations = matches(query);
      const options = conversations.map((conversation) =>
        option(conversation, openConversation, (element) => activate(listed.options.indexOf(element))),
      );
      listed = { query, conversations, options };
      section()?.remove();
      if (options.length) {
        const list = el('div', 'space-y-1', ...options);
        const box = el(
          'section',
          'py-1',
          el('div', 'px-3 pb-1 pt-2 command-menu-label font-semibold uppercase text-text-dim', 'Conversations'),
          list,
        );
        box.id = SECTION_ID;
        box.setAttribute(OWN_ATTR, '');
        results.append(box);
      }
    }
    // Canvas's own results may have rendered after ours.
    const box = section();
    if (box && results.lastElementChild !== box) results.append(box);
    // Canvas's "No commands found" goes while there are some.
    for (const element of results.children) {
      if (element === box || element.tagName === 'SECTION') continue;
      const hide = !!box;
      toggleAttr(element, 'hidden', hide);
      toggleAttr(element, 'data-extras-hidden', hide);
    }
  }

  // Keys are heard before Canvas's own handlers: ↓ from Canvas's last option
  // moves on to ours, ↑ from our first goes back, and Enter opens ours.
  function onKeyDown(event) {
    if (!settings.commandMenuConversations || event.isComposing) return;
    if (event.target !== input() || !listed.options.length) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    let next = null;
    if (event.key === 'ArrowDown') {
      if (active !== -1) next = Math.min(active + 1, listed.options.length - 1);
      else {
        const own = canvasOptions();
        const current = event.target.getAttribute('aria-activedescendant');
        if (!own.length || !current || own.at(-1).id === current) next = 0;
      }
    } else if (event.key === 'ArrowUp' && active !== -1) {
      next = active - 1;
    } else if (event.key === 'Enter' && active !== -1) {
      event.preventDefault();
      event.stopPropagation();
      openConversation(listed.conversations[active]);
      return;
    }
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    activate(next);
  }

  // Typing changes the query, which doesn't always change Canvas's results.
  function onInput(event) {
    if (event.target === input()) sync();
  }
  function onMouseMove(event) {
    const target = event.target.closest?.('[role="option"]');
    if (target && !target.closest(`#${SECTION_ID}`) && target.closest(COMMAND_MENU)) activate(-1);
  }

  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('input', onInput, true);
  return {
    refresh: sync,
    onDomChange: sync,
    dispose() {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('input', onInput, true);
      window.removeEventListener('mousemove', onMouseMove, true);
      clear();
    },
  };
}
