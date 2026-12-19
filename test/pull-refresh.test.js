import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start } from './helpers.js';

const BODY = `
  <div id="chat" style="overflow-y: auto"><p id="message">Hi</p></div>
  <div data-testid="chat-input" contenteditable="true"></div>`;
const ON = { mobileFixes: true };

// Running as the installed app, or in a browser tab, and counting reloads.
function app(page, installed = true) {
  page.window.matchMedia = (query) => ({ matches: installed && query.includes('standalone') });
  const reloads = [];
  page.window.history.go = (delta) => reloads.push(delta);
  return reloads;
}

function touch(page, type, y, target, x = 100) {
  const event = new page.window.Event(type, { bubbles: true });
  const point = { clientX: x, clientY: y };
  Object.assign(event, {
    touches: type === 'touchend' ? [] : [point],
    changedTouches: [point],
  });
  target.dispatchEvent(event);
}

function pull(page, { from = 100, to = 300, x = 100, target = page.document.getElementById('message'), end = true } = {}) {
  touch(page, 'touchstart', from, target);
  for (let y = from + 20; y <= to; y += 20) touch(page, 'touchmove', y, target, x === 100 ? 100 : 100 + (y - from) * x);
  if (end) touch(page, 'touchend', to, target);
}
const mark = (page) => page.document.getElementById('openhands-extras-pull-refresh');

test('a pull down from the top reloads the installed app, showing a mark as it goes', async (t) => {
  const { page } = await start(t, { body: BODY, settings: ON });
  const reloads = app(page);
  pull(page, { end: false });
  assert.ok(mark(page));

  touch(page, 'touchend', 300, page.document.getElementById('message'));
  assert.equal(mark(page), null);
  assert.deepEqual(reloads, [0]);
});

test('a short pull shows the mark, but lets go without reloading', async (t) => {
  const { page } = await start(t, { body: BODY, settings: ON });
  const reloads = app(page);
  pull(page, { to: 160, end: false });
  assert.ok(mark(page));

  touch(page, 'touchend', 160, page.document.getElementById('message'));
  assert.equal(mark(page), null);
  assert.deepEqual(reloads, []);
});

test('is off without Mobile fixes, and in a browser tab, which has its own', async (t) => {
  const { page } = await start(t, { body: BODY });
  const reloads = app(page);
  pull(page);
  assert.deepEqual(reloads, []);

  await page.changeSettings(ON);
  app(page, false);
  pull(page);
  assert.equal(mark(page), null);
  assert.deepEqual(reloads, []);
});

test('leaves pulls that scroll something back up, or start in the message box or a dialog', async (t) => {
  const { page } = await start(t, { body: BODY, settings: ON });
  const reloads = app(page);
  const chat = page.document.getElementById('chat');
  Object.defineProperty(chat, 'scrollTop', { value: 50, configurable: true });
  pull(page);
  Object.defineProperty(chat, 'scrollTop', { value: 0, configurable: true });

  pull(page, { target: page.document.querySelector('[data-testid="chat-input"]') });
  page.document.body.insertAdjacentHTML('beforeend', '<div role="dialog" aria-modal="true"></div>');
  pull(page);

  assert.deepEqual(reloads, []);
});

test('leaves pulls while the message box holds a message not sent yet', async (t) => {
  const { page } = await start(t, { body: BODY, settings: ON });
  const reloads = app(page);
  const composer = page.document.querySelector('[data-testid="chat-input"]');
  composer.textContent = 'Half a thought';
  pull(page);
  assert.equal(mark(page), null);

  composer.textContent = '  ';
  pull(page, { end: false });
  composer.textContent = 'Typed mid-pull';
  touch(page, 'touchend', 300, page.document.getElementById('message'));

  assert.deepEqual(reloads, []);
});

test("pulls on the phone's open sidebar, which newer Canvases make a modal dialog", async (t) => {
  const { page } = await start(t, { body: BODY, settings: ON });
  const reloads = app(page);
  page.document.body.insertAdjacentHTML(
    'beforeend',
    '<aside data-testid="sidebar-mobile-drawer" role="dialog" aria-modal="true"><p id="card">Chat</p></aside>',
  );
  pull(page, { target: page.document.getElementById('card') });

  assert.deepEqual(reloads, [0]);
});

test('lets go of a pull that turns sideways or goes back up', async (t) => {
  const { page } = await start(t, { body: BODY, settings: ON });
  const reloads = app(page);
  pull(page, { x: 2 });
  assert.equal(mark(page), null);

  const target = page.document.getElementById('message');
  pull(page, { end: false });
  touch(page, 'touchmove', 50, target);
  touch(page, 'touchend', 50, target);

  assert.equal(mark(page), null);
  assert.deepEqual(reloads, []);
});

test('the mark goes when switched off mid-pull, or the app is disposed', async (t) => {
  const { page, dispose } = await start(t, { body: BODY, settings: ON });
  app(page);
  pull(page, { end: false });
  await page.changeSettings({});
  assert.equal(mark(page), null);

  await page.changeSettings(ON);
  pull(page, { end: false });
  dispose();
  assert.equal(mark(page), null);
});
