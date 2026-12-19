// Pull to refresh, part of Mobile fixes: the installed app has no reload
// button, so pulling down from the top of the chat, the sidebar or any page
// shows a refresh mark that follows your finger, and letting go once it's
// far enough reloads the page. Browser tabs keep their own.

import { el, OWN_ATTR } from './dom.js';
import { COMPOSER, dialogOpen, typing } from './canvas.js';
import { settings } from './settings.js';

const INDICATOR_ID = 'openhands-extras-pull-refresh';
// How far down a pull goes to reload, and the most the mark moves, in px.
const PULL_PX = 120;
const MAX_OFFSET_PX = 72;
const REFRESH_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>';

// Installed, the app runs without the browser's toolbars, as on iOS's home
// screen.
const installed = () =>
  !!window.matchMedia?.('(display-mode: standalone), (display-mode: fullscreen)').matches ||
  window.navigator.standalone === true;

// A message typed but not sent yet, which a reload would lose.
function drafting() {
  const composer = document.querySelector(COMPOSER);
  return !!(composer?.value ?? composer?.textContent)?.trim();
}

// Pulls start from the top of whatever scrolls under the finger, and not in
// a field, the terminal or a dialog, which keep their own touches, or while
// the message box holds a draft.
function canPull(target) {
  if (typing(target) || target.closest?.('.xterm, .monaco-editor') || dialogOpen() || drafting()) return false;
  for (let element = target; element?.nodeType === Node.ELEMENT_NODE; element = element.parentElement) {
    if (element.scrollTop > 0) return false;
  }
  return true;
}

export function pullToRefresh() {
  let start = null;
  // Whether the pull has gone far enough to reload.
  let ready = false;
  const indicator = () => document.getElementById(INDICATOR_ID);

  function show(dy) {
    let mark = indicator();
    if (!mark) {
      mark = el('div', 'flex size-9 items-center justify-center rounded-full border border-border bg-surface text-contrast');
      mark.id = INDICATOR_ID;
      mark.setAttribute(OWN_ATTR, '');
      mark.setAttribute('aria-hidden', 'true');
      mark.innerHTML = REFRESH_ICON;
      mark.style.cssText = 'position: fixed; top: 0; left: 50%; z-index: 80; pointer-events: none;';
      document.body.append(mark);
    }
    const progress = Math.min(dy / PULL_PX, 1);
    const offset = progress * MAX_OFFSET_PX;
    mark.style.transform = `translate(-50%, ${offset - 40}px) rotate(${progress * 270}deg)`;
    mark.style.opacity = String(progress < 1 ? 0.4 + progress * 0.4 : 1);
    ready = progress >= 1;
  }

  const reset = () => {
    start = null;
    ready = false;
    indicator()?.remove();
  };

  const onStart = (event) => {
    start = null;
    if (!settings.mobileFixes || event.touches.length !== 1 || !installed()) return;
    if (!canPull(event.target)) return;
    const touch = event.touches[0];
    start = { x: touch.clientX, y: touch.clientY };
  };
  // Mostly down: a pull that turns sideways or goes back up past where it
  // started is let go.
  const onMove = (event) => {
    if (!start) return;
    const touch = event.touches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (event.touches.length !== 1 || dy < 0 || Math.abs(dx) > dy) {
      if (dy < 0 || Math.abs(dx) > Math.max(dy, 10)) reset();
      return;
    }
    show(dy);
  };
  const onEnd = () => {
    const reload = ready && !drafting();
    reset();
    // history.go(0) reloads, as location.reload() does.
    if (reload) window.history.go(0);
  };
  const listeners = [
    ['touchstart', onStart],
    ['touchmove', onMove],
    ['touchend', onEnd],
    ['touchcancel', reset],
  ];
  for (const [type, listener] of listeners) {
    window.addEventListener(type, listener, { capture: true, passive: true });
  }
  return {
    refresh() {
      if (!settings.mobileFixes) reset();
    },
    dispose() {
      for (const [type, listener] of listeners) {
        window.removeEventListener(type, listener, { capture: true });
      }
      reset();
    },
  };
}
