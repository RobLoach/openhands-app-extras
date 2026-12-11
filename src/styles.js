// Features that are only a style: Wide chat, Focused new chat, the
// sidebar's Hide switches, Mobile fixes and the accessibility settings.

import { removeElement, setStyle } from './dom.js';
import { MOBILE_DRAWER } from './canvas.js';
import { optionValue, settings } from './settings.js';

// The chat thread is the only max-w-200 element that is also h-full, so the
// Customize, Settings and home launcher columns keep their width. Unlayered
// CSS beats Tailwind's @layer utilities regardless of specificity.
export const WIDE_CHAT = '[data-agent-server-ui] .max-w-200.h-full.min-h-0';
const WIDE_CHAT_CSS = `${WIDE_CHAT} { max-width: none; }`;

// The new chat page (HomeChatLauncher) puts its heading and tagline
// (HomeHeaderTitle) above the message box, which stays where Canvas puts it.
export const HOME_HEADING =
  '[data-testid="home-chat-launcher"] div:has(> div > [data-testid="home-header-subtitle"])';
const FOCUSED_NEW_CHAT_CSS = `
${HOME_HEADING} { display: none; }`;

// The sidebar (shown on wide screens, and in the drawer on phones) starts
// with a Search commands button, a direct child of its flex nav, so its gap
// goes with it; Ctrl/Cmd+K still opens the command menu. Its footer starts
// with Canvas's version tile, shown there only when there's a new version.
export const COMMAND_SEARCH = '[data-testid="command-menu-trigger"]';
const HIDE_COMMAND_SEARCH_CSS = `
${COMMAND_SEARCH} { display: none; }`;
export const UPDATE_NOTICE = '[data-testid="agent-canvas-version-tile"]';
const HIDE_UPDATE_NOTICE_CSS = `
${UPDATE_NOTICE} { display: none; }`;

// Canvas's dialogs (ModalBackdrop: a fixed backdrop, then the content)
// centre fixed-width content with no height limit, so on a phone a tall or
// wide one runs off the screen, out of reach. The Automate pages' tab strip
// (ManifestSubpageLayout) gives its links equal widths that cut their names
// off, though it can scroll. The sidebar's drawer takes the screen's full
// width, closing with its own close button, with its right edge padded like
// its left, and a conversation's hover preview, which opens beside it with
// no room, is hidden.
//
// Canvas's shell is 100vh tall, which on phones includes the space behind
// the browser's toolbars, hiding the message box under them; 100dvh is the
// space you see. Touch screens can't hover, so controls Canvas only shows on
// hover show all the time there.
//
// The phone rules follow Canvas's md breakpoint, 48rem in the browser's own
// font size, as media queries take it, so they match its layout at any font
// size.
export const MODAL_FRAME = '[role="dialog"][aria-modal="true"].fixed.inset-0 > .fixed.inset-0 + .relative';
export const HOVER_PREVIEW = '[data-testid="conversation-card-preview"]';
export const FULL_HEIGHT_ROOT = '[data-testid="root-layout"].h-screen';
export const MOBILE_NAV_LINK = '[data-testid$="-navbar-mobile"] > a';
// Controls shown only on hover, and the hover preview's popup.
export const HOVER_SHOWN = '[class*="hover:opacity-100"]';
export const GROUP_HOVER_SHOWN = '[class*="group-hover"][class*=":visible"]';
export const HOVER_PREVIEW_POPUP = `.shadow-xl:has(> ${HOVER_PREVIEW})`;
const MOBILE_FIXES_CSS = `
${FULL_HEIGHT_ROOT} { height: 100dvh; }
@media (hover: none) {
  ${HOVER_SHOWN} { opacity: 1; }
  ${GROUP_HOVER_SHOWN} { visibility: visible; }
}
@media not all and (min-width: 48rem) {
  ${MODAL_FRAME} {
    box-sizing: border-box; max-width: 100vw; max-height: 100dvh;
    overflow-y: auto; padding: 0.75rem;
  }
  ${MODAL_FRAME} > * { max-width: 100%; }
  ${MOBILE_NAV_LINK} { flex: none; width: auto; }
  ${MOBILE_DRAWER} {
    width: 100%; border-right: none; padding-right: 0.625rem;
  }
  [role="tooltip"]:has(${HOVER_PREVIEW}), ${HOVER_PREVIEW_POPUP} { display: none; }
}`;

// The page's root font size, which Canvas's rem-based sizes follow, from the
// browser's own, so a size set there still counts.
const fontSizeCss = () => {
  const size = optionValue('fontSize');
  return size ? `html { font-size: ${size}; }` : null;
};

// Animations end at once rather than not at all, as some of Canvas's wait
// for theirs to end, e.g. before closing a panel.
const REDUCE_MOTION_CSS = `
*, *::before, *::after {
  animation-duration: 0.01ms !important; animation-iteration-count: 1 !important;
  animation-delay: 0s !important; transition-duration: 0.01ms !important;
  transition-delay: 0s !important; scroll-behavior: auto !important;
}`;

// Canvas underlines some links only on hover, and takes the outline off many
// controls, or draws a faint 1px ring.
export const HOVER_UNDERLINE_LINK = 'a[href].hover\\:underline';
const CLEAR_FOCUS_CSS = `
${HOVER_UNDERLINE_LINK} { text-decoration-line: underline; text-underline-offset: 2px; }
:focus-visible {
  outline: 3px solid var(--color-focus, Highlight) !important; outline-offset: 2px !important;
}`;

// 44px, as WCAG 2.5.5 asks, for controls; inline links in text are left as
// they are, as min-height doesn't apply to them.
const BIGGER_TAP_TARGETS_CSS = `
@media (pointer: coarse) {
  button, [role="button"], a[href], select, summary { min-height: 2.75rem; }
  button[aria-label], [role="button"][aria-label] { min-width: 2.75rem; }
}`;

// The switches that are only a style, by key: their CSS, or what makes it
// from the settings, or null for none.
export const STYLE_SWITCHES = {
  wideChat: WIDE_CHAT_CSS,
  focusedNewChat: FOCUSED_NEW_CHAT_CSS,
  hideCommandSearch: HIDE_COMMAND_SEARCH_CSS,
  hideUpdateNotice: HIDE_UPDATE_NOTICE_CSS,
  mobileFixes: MOBILE_FIXES_CSS,
  fontSize: fontSizeCss,
  reduceMotion: REDUCE_MOTION_CSS,
  clearFocus: CLEAR_FOCUS_CSS,
  biggerTapTargets: BIGGER_TAP_TARGETS_CSS,
};

// A style, added while it's on, as openhands-extras-<key in kebab case>.
export function styleSwitch(key, css) {
  const id = `openhands-extras-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
  return {
    refresh() {
      const style = typeof css === 'function' ? css() : settings[key] && css;
      if (style) setStyle(id, style);
      else removeElement(id);
    },
    dispose: () => removeElement(id),
  };
}
