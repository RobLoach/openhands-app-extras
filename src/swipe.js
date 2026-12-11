// Swipe sidebar: a one-finger swipe opens and closes Canvas's sidebar, and a
// conversation's side panel, by pressing Canvas's own buttons.
//
// On phones, a swipe right from the screen's left edge, or anywhere on a
// conversation's chat or the New chat page, opens the sidebar's drawer, and a
// swipe left closes it. On wider touch screens, a swipe right from there or
// the collapsed rail expands the sidebar, and a swipe left on it collapses it.
//
// A swipe left on the chat opens the side panel: beside the chat, where a
// swipe right on the chat hides it again before expanding the sidebar, or on
// screens up to 1024px wide, as a page, where a swipe right from the edge or
// its top bar goes back.
//
// The chat and the New chat page leave out the message box, and the panel,
// whose editor and terminal scroll sideways their own way.

import { COMPOSER, dialogOpen, MOBILE_DRAWER } from './canvas.js';
import { CHAT } from './collapse-activity.js';
import { settings } from './settings.js';

export const MOBILE_MENU_TOGGLE = '[data-testid="sidebar-mobile-menu-toggle"]';
const MOBILE_DRAWER_OPEN = `${MOBILE_DRAWER}[aria-hidden="false"]`;
export const MOBILE_DRAWER_CLOSE = '[data-testid="sidebar-mobile-drawer-close"]';
export const SIDEBAR_RAIL = 'aside[data-collapsed]';
export const COLLAPSE_TOGGLE = '[data-testid="sidebar-collapse-toggle"]';
export const NEW_CHAT = '[data-testid="home-screen"]';
export const PANEL_TOGGLE = '[data-testid="right-panel-toggle"]';
export const PANEL_PAGE_TOP = '[data-testid="conversation-mobile-panel-top"]';
export const PANEL_PAGE_BACK = '[data-testid="conversation-mobile-panel-back"]';

// How far from the left edge a swipe that opens the sidebar starts, how far
// it goes, and how long it takes at most, so a slow drag, e.g. selecting
// text, isn't one. A quick flick can be shorter, as long as it's this fast,
// in px per ms. It's mostly sideways: twice as far across as up or down.
const EDGE_PX = 32;
const MIN_PX = 60;
const MAX_MS = 800;
const FLICK_PX = 24;
const FLICK_SPEED = 0.5;

// Canvas's md breakpoint, where its rail replaces the drawer, in the
// browser's own rem, as media queries are.
const wide = () => !!window.matchMedia?.('(min-width: 48rem)').matches;

// Whether something under a touch could scroll sideways as a swipe right, or
// left, would scroll it, e.g. a wide table or code block, which keeps the
// swipe, as it starts: by the end, the browser may have scrolled it already.
function scrollsAcross(target, right) {
  for (let element = target; element?.nodeType === Node.ELEMENT_NODE; element = element.parentElement) {
    const room = right
      ? element.scrollLeft
      : element.scrollWidth - element.clientWidth - element.scrollLeft;
    // Text cut off with an ellipsis is wider than its box too, but hidden.
    if (room >= 1 && /auto|scroll/.test(window.getComputedStyle(element).overflowX)) return true;
  }
  return false;
}

const onChat = (start) => !!start.target.closest?.(CHAT);
const fromEdge = (start) => start.x <= EDGE_PX;
// Where a swipe right opens the sidebar: the edge, the chat, or the New chat
// page, but its message box.
const opensSidebar = (start) =>
  fromEdge(start) ||
  onChat(start) ||
  (!!start.target.closest?.(NEW_CHAT) && !start.target.closest(COMPOSER));

// The side panel: beside the chat, where its toggle is pressed while it
// shows, or below 1024px, a page of its own, with a Back button.
function panelButtonFor(start, right) {
  const back = document.querySelector(PANEL_PAGE_BACK);
  if (back) return right && (fromEdge(start) || start.target.closest?.(PANEL_PAGE_TOP)) ? back : null;
  const panel = document.querySelector(PANEL_TOGGLE);
  const shown = panel?.getAttribute('aria-pressed') === 'true';
  return onChat(start) && right === shown ? panel : null;
}

// A drawer that's mounted but not yet open may be opening: newer Canvases
// open it themselves on a swipe right from the chat, and pressing its toggle
// then would close it again.
function sidebarButtonFor(start, right) {
  if (wide()) {
    const rail = document.querySelector(SIDEBAR_RAIL);
    const collapsed = rail?.dataset.collapsed === 'true';
    const onRail = !!rail?.contains(start.target);
    const from = right ? collapsed && (onRail || opensSidebar(start)) : !collapsed && onRail;
    return from ? rail.querySelector(COLLAPSE_TOGGLE) : null;
  }
  const drawer = document.querySelector(MOBILE_DRAWER);
  if (drawer) {
    return !right && drawer.matches(MOBILE_DRAWER_OPEN) ? drawer.querySelector(MOBILE_DRAWER_CLOSE) : null;
  }
  return right && opensSidebar(start) ? document.querySelector(MOBILE_MENU_TOGGLE) : null;
}

// The drawer, while it's there, takes every swipe; otherwise the panel goes
// first, so a swipe right on the chat hides it before expanding the sidebar.
function buttonFor(start, right) {
  if (!wide() && document.querySelector(MOBILE_DRAWER)) return sidebarButtonFor(start, right);
  return panelButtonFor(start, right) ?? sidebarButtonFor(start, right);
}

export function swipeSidebar() {
  let start = null;
  const onStart = (event) => {
    const touch = event.touches[0];
    start =
      settings.swipeSidebar && event.touches.length === 1
        ? {
            x: touch.clientX,
            y: touch.clientY,
            target: event.target,
            time: Date.now(),
            scrolls: { right: scrollsAcross(event.target, true), left: scrollsAcross(event.target, false) },
          }
        : null;
  };
  const onEnd = (event) => {
    const touch = event.changedTouches[0];
    const from = start;
    start = null;
    const ms = Date.now() - (from?.time ?? 0);
    if (!from || !touch || event.touches.length || ms > MAX_MS) return;
    const dx = touch.clientX - from.x;
    const dy = touch.clientY - from.y;
    const across = Math.abs(dx);
    const far = across >= MIN_PX || (across >= FLICK_PX && across >= FLICK_SPEED * ms);
    if (!far || Math.abs(dy) * 2 > across || from.scrolls[dx > 0 ? 'right' : 'left']) return;
    if (dialogOpen()) return;
    buttonFor(from, dx > 0)?.click();
  };
  const onCancel = () => (start = null);
  const listeners = [
    ['touchstart', onStart],
    ['touchend', onEnd],
    ['touchcancel', onCancel],
  ];
  for (const [type, listener] of listeners) {
    window.addEventListener(type, listener, { capture: true, passive: true });
  }
  return {
    dispose() {
      for (const [type, listener] of listeners) {
        window.removeEventListener(type, listener, { capture: true });
      }
    },
  };
}
