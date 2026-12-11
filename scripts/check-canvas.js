// Checks the selectors this app depends on against a running Agent Canvas:
// npm run check:canvas. It only opens pages: the home page, a conversation
// and Customize > Apps. CANVAS_URL is Canvas's address, CANVAS_API_KEY its
// session API key (or ~/.openhands/agent-canvas/api-key.txt) and
// CANVAS_CONVERSATION the conversation to open, the sidebar's first by default.
// Also in openhands-app-voice; keep the two in step.

import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import {
  CANVAS_DIALOG,
  CANVAS_MANIFEST,
  COMPOSER,
  CONVERSATION_CARD,
  CONVERSATION_PATH,
  THEME_ROOT,
  TITLE,
  TITLE_INPUT,
} from '../src/canvas.js';
import { CARD_TITLE } from '../src/unread.js';
import { SCROLL_TO_BOTTOM } from '../src/shortcuts.js';
import { COMMAND_MENU, COMMAND_RESULTS, COMMAND_SEARCH_INPUT } from '../src/command-menu.js';
import { CHAT, EVENT_TITLE, STATUS_ICON } from '../src/collapse-activity.js';
import { MARKDOWN_TABLE } from '../src/tables.js';
import { FAVICON_LINKS } from '../src/status.js';
import { SAFE_AREA_ROOT, VIEWPORT_META } from '../src/installable.js';
import { APP_SIDEBAR_LINKS, appSidebarLink, CUSTOMIZE_APPS_LINK } from '../src/pages.js';
import {
  COMMAND_SEARCH,
  FULL_HEIGHT_ROOT,
  GROUP_HOVER_SHOWN,
  HOME_HEADING,
  HOVER_PREVIEW,
  HOVER_PREVIEW_POPUP,
  HOVER_SHOWN,
  HOVER_UNDERLINE_LINK,
  MOBILE_DRAWER,
  MOBILE_NAV_LINK,
  MODAL_FRAME,
  UPDATE_NOTICE,
  WIDE_CHAT,
} from '../src/styles.js';
import {
  COLLAPSE_TOGGLE,
  MOBILE_DRAWER_CLOSE,
  MOBILE_MENU_TOGGLE,
  NEW_CHAT,
  PANEL_PAGE_BACK,
  PANEL_PAGE_TOP,
  PANEL_TOGGLE,
  SIDEBAR_RAIL,
} from '../src/swipe.js';

const { name: APP_NAME } = JSON.parse(
  readFileSync(new URL('../canvas-extension.json', import.meta.url), 'utf8'),
);

const SIDEBAR = ['home', 'conversation'];
// Each selector, the pages it's looked for on, and whether Canvas always has
// it there. A selector only seen in some states, e.g. a conversation with a
// Markdown table, is "not seen" when missing rather than a failure. A
// cardLink entry counts the cards whose link is to a conversation.
const SELECTORS = [
  { name: 'Theme root', selector: THEME_ROOT, pages: SIDEBAR, always: true },
  { name: 'Root layout (full height)', selector: FULL_HEIGHT_ROOT, pages: SIDEBAR, always: true },
  { name: 'Root layout (safe area)', selector: SAFE_AREA_ROOT, pages: SIDEBAR, always: true },
  { name: 'Viewport meta', selector: VIEWPORT_META, pages: ['home'], always: true },
  { name: 'Favicon links', selector: FAVICON_LINKS, pages: ['home'], always: true },
  { name: 'Canvas manifest', selector: CANVAS_MANIFEST, pages: ['home'], always: false },
  { name: 'Conversation cards', selector: CONVERSATION_CARD, pages: SIDEBAR, always: true },
  { name: 'Conversation card links', selector: CONVERSATION_CARD, cardLink: true, pages: SIDEBAR, always: true },
  { name: 'Conversation card titles', selector: CARD_TITLE, pages: SIDEBAR, always: true },
  { name: 'Conversation hover preview', selector: HOVER_PREVIEW, pages: SIDEBAR, always: false },
  { name: 'Hover preview popup', selector: HOVER_PREVIEW_POPUP, pages: SIDEBAR, always: false },
  { name: 'Shown on hover', selector: HOVER_SHOWN, pages: SIDEBAR, always: false },
  { name: 'Shown on group hover', selector: GROUP_HOVER_SHOWN, pages: SIDEBAR, always: false },
  { name: 'Links underlined on hover', selector: HOVER_UNDERLINE_LINK, pages: [...SIDEBAR, 'apps'], always: false },
  { name: 'App settings sidebar link', selector: appSidebarLink(APP_NAME), pages: ['home'], always: false },
  { name: 'App sidebar links', selector: APP_SIDEBAR_LINKS, pages: ['home'], always: false },
  { name: 'Search commands button', selector: COMMAND_SEARCH, pages: SIDEBAR, always: true },
  { name: 'Update notice', selector: UPDATE_NOTICE, pages: SIDEBAR, always: false },
  { name: 'Message box', selector: COMPOSER, pages: SIDEBAR, always: true },
  { name: 'New chat heading', selector: HOME_HEADING, pages: ['home'], always: true },
  { name: 'Chat container', selector: CHAT, pages: ['conversation'], always: true },
  { name: 'Wide chat column', selector: WIDE_CHAT, pages: ['conversation'], always: true },
  { name: 'Conversation title', selector: TITLE, pages: ['conversation'], always: true },
  { name: 'Conversation title input', selector: TITLE_INPUT, pages: ['conversation'], always: false },
  { name: 'Event titles', selector: EVENT_TITLE, pages: ['conversation'], always: false },
  { name: 'Event status icons', selector: STATUS_ICON, pages: ['conversation'], always: false },
  { name: 'Scroll to bottom button', selector: SCROLL_TO_BOTTOM, pages: ['conversation'], always: false },
  { name: 'Markdown tables', selector: MARKDOWN_TABLE, pages: ['conversation'], always: false },
  { name: 'Dialogs', selector: CANVAS_DIALOG, pages: SIDEBAR, always: false },
  { name: 'Dialog frames', selector: MODAL_FRAME, pages: SIDEBAR, always: false },
  { name: 'Mobile navbar links', selector: MOBILE_NAV_LINK, pages: SIDEBAR, always: false },
  { name: 'Mobile sidebar drawer', selector: MOBILE_DRAWER, pages: SIDEBAR, always: false },
  { name: 'Mobile drawer close button', selector: MOBILE_DRAWER_CLOSE, pages: SIDEBAR, always: false },
  { name: 'Mobile menu button', selector: MOBILE_MENU_TOGGLE, pages: SIDEBAR, always: false },
  { name: 'Sidebar rail', selector: SIDEBAR_RAIL, pages: SIDEBAR, always: true },
  { name: 'Sidebar collapse toggle', selector: COLLAPSE_TOGGLE, pages: SIDEBAR, always: true },
  { name: 'New chat page', selector: NEW_CHAT, pages: ['home'], always: true },
  { name: 'Side panel toggle', selector: PANEL_TOGGLE, pages: ['conversation'], always: true },
  { name: 'Side panel page top bar', selector: PANEL_PAGE_TOP, pages: ['conversation'], always: false },
  { name: 'Side panel page Back button', selector: PANEL_PAGE_BACK, pages: ['conversation'], always: false },
  { name: 'Command menu', selector: COMMAND_MENU, pages: ['menu'], always: true },
  { name: 'Command menu search', selector: `${COMMAND_MENU} ${COMMAND_SEARCH_INPUT}`, pages: ['menu'], always: true },
  { name: 'Command menu results', selector: `${COMMAND_MENU} ${COMMAND_RESULTS}`, pages: ['menu'], always: true },
  { name: 'Command menu close', selector: `${COMMAND_MENU} .command-menu-backdrop`, pages: ['menu'], always: true },
  { name: 'Customize Apps link', selector: CUSTOMIZE_APPS_LINK, pages: ['apps'], always: true },
];

const base = new URL(process.env.CANVAS_URL || 'http://localhost:8000');
const keyFile = join(homedir(), '.openhands', 'agent-canvas', 'api-key.txt');
const apiKey =
  process.env.CANVAS_API_KEY?.trim() ||
  (existsSync(keyFile) ? readFileSync(keyFile, 'utf8').trim() : '');

// A problem reaching Canvas, rather than with its markup.
class SetupError extends Error {}
function fail(message) {
  throw new SetupError(message);
}

let browser;
try {
  browser = await chromium.launch();
} catch (error) {
  console.error(
    `Couldn't start Chromium (${error.message.split('\n')[0]}).\n` +
      'Install the one playwright-core expects with: npx playwright-core install chromium',
  );
  process.exit(2);
}

try {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  // Canvas keeps its backends in localStorage: point it at its own ingress,
  // with the session key, past its first-run onboarding.
  await context.addInitScript((key) => {
    if (key) {
      localStorage.setItem(
        'openhands-backends',
        JSON.stringify([
          { id: 'default-local', name: 'Local', host: location.origin, apiKey: key, kind: 'local' },
        ]),
      );
      localStorage.setItem('openhands-active-backend', 'default-local');
    }
    localStorage.setItem('openhands-onboarded', '1');
  }, apiKey);
  // Only Canvas itself: no telemetry or other third parties.
  await context.route((url) => url.origin !== base.origin, (route) => route.abort());
  const page = await context.newPage();
  let rejected = false;
  page.on('response', (response) => {
    if (response.status() === 401 && new URL(response.url()).pathname.startsWith('/api/')) {
      rejected = true;
    }
  });

  const open = async (path, ready) => {
    await page
      .goto(new URL(path, base).href, { waitUntil: 'networkidle' })
      .catch((error) => fail(`Couldn't open ${base.origin}${path}: ${error.message.split('\n')[0]}`));
    await page.waitForSelector(ready, { timeout: 20000 }).catch(() => {});
    // Let late chat events and lazy panels render.
    await page.waitForTimeout(1500);
  };
  const count = (entry) =>
    page.evaluate(
      ({ selector, cardLink, path }) => {
        const found = [...document.querySelectorAll(selector)];
        if (!cardLink) return found.length;
        const pattern = new RegExp(path, 'i');
        return found.filter((card) => {
          const href = card.closest('a[href]')?.getAttribute('href');
          return href && pattern.test(new URL(href, location.href).pathname);
        }).length;
      },
      { selector: entry.selector, cardLink: !!entry.cardLink, path: CONVERSATION_PATH.source },
    );

  const results = [];
  const visited = {};
  async function check(pageName) {
    visited[pageName] = new URL(page.url()).pathname;
    for (const entry of SELECTORS.filter(({ pages }) => pages.includes(pageName))) {
      const matched = await count(entry);
      results.push({ entry, pageName, matched });
    }
  }

  await open('/', CONVERSATION_CARD);
  if (await page.$('[data-testid="first-run-onboarding-screen"]')) {
    fail(
      `Canvas at ${base.origin} is asking for a backend: set CANVAS_API_KEY ` +
        `or put its session API key in ${keyFile}.`,
    );
  }
  if (rejected) {
    fail(`Canvas's Agent Server at ${base.origin} rejected the session API key.`);
  }
  await check('home');
  // The command menu, opened from the home page.
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
  await page.waitForSelector(COMMAND_MENU, { timeout: 5000 }).catch(() => {});
  await check('menu');
  await page.keyboard.press('Escape');

  const id =
    process.env.CANVAS_CONVERSATION ||
    (await page.evaluate(
      ({ card, path }) => {
        for (const element of document.querySelectorAll(card)) {
          const href = element.closest('a[href]')?.getAttribute('href');
          const id = href && new URL(href, location.href).pathname.match(new RegExp(path, 'i'))?.[1];
          if (id) return id;
        }
        return null;
      },
      { card: CONVERSATION_CARD, path: CONVERSATION_PATH.source },
    ));
  if (id) {
    await open(`/conversations/${id}`, CHAT);
    // Scrolled up, so Canvas shows its button down to the latest message.
    await page.evaluate((chat) => {
      const element = document.querySelector(chat);
      if (element) element.scrollTop = 0;
    }, CHAT);
    await page.waitForTimeout(500);
    await check('conversation');
  }

  await open('/apps', CUSTOMIZE_APPS_LINK);
  await check('apps');

  console.log(`Agent Canvas at ${base.origin}`);
  for (const [pageName, path] of Object.entries(visited)) {
    console.log(`  ${pageName.padEnd(13)} ${path}`);
  }
  if (!id) console.log('  conversation  none in the sidebar, so not checked');
  console.log('');
  const width = Math.max(...SELECTORS.map(({ name }) => name.length));
  let missing = 0;
  for (const { entry, pageName, matched } of results) {
    let result = String(matched);
    if (!matched && entry.always) {
      result = 'MISSING';
      missing++;
    } else if (!matched) {
      result = 'not seen';
    }
    console.log(`${entry.name.padEnd(width)}  ${pageName.padEnd(12)}  ${result}`);
  }
  console.log('');
  console.log(
    missing
      ? `${missing} selector(s) Canvas should always have are missing.`
      : 'Every selector Canvas should always have matched.',
  );
  process.exitCode = missing ? 1 : 0;
} catch (error) {
  if (!(error instanceof SetupError)) throw error;
  console.error(error.message);
  process.exitCode = 2;
} finally {
  await browser.close();
}
