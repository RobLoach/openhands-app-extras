import { test } from 'node:test';
import assert from 'node:assert/strict';
import { A, B, flush, start } from './helpers.js';

const READ = 'openhands-extras:read';
// Canvas's links have dashes, which the Agent Server's ids drop.
const dashed = (id) =>
  `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}`;
// The sidebar's conversation cards, as Canvas renders them.
const card = (id, title) =>
  `<a href="/conversations/${dashed(id)}?backend=local"><div data-testid="conversation-card"><div><span data-testid="conversation-status-working"></span><p data-testid="conversation-card-title">${title}</p></div></div></a>`;
const SIDEBAR = `<div data-testid="conversation-panel">${card(A, 'Alpha')}${card(B, 'Beta')}</div>`;

const EARLIER = '2026-10-24T10:00:00.000000Z';
const LATER = '2026-10-24T11:00:00.000000Z';
const LATEST = '2026-10-24T12:00:00.000000Z';
const SWEEP = '/api/conversations/search?sort_order=UPDATED_AT_DESC&limit=10';

// The titles marked unread, in sidebar order.
const unread = (page) =>
  [...page.document.querySelectorAll('[data-extras-unread]')].map(
    (dot) => dot.previousElementSibling.textContent,
  );

const open = (t, { path = '/apps', settings = { unreadMarkers: true }, ...options } = {}) =>
  start(t, {
    path,
    body: SIDEBAR,
    settings,
    updated: { [A]: EARLIER, [B]: EARLIER },
    ...options,
  });

test('counts everything so far as read, then marks what changes', async (t) => {
  const { page, host } = await open(t);
  assert.deepEqual(unread(page), []);
  assert.equal(JSON.parse(page.window.localStorage.getItem(READ)).since, Date.parse(EARLIER));

  host.updated[A] = LATER;
  await page.wait(60_000);
  assert.deepEqual(unread(page), ['Alpha']);
  const dot = page.document.querySelector('[data-extras-unread]');
  assert.equal(dot.textContent, 'Unread', 'named for screen readers');
  assert.equal(host.requests.at(-1), SWEEP);
});

test('clears a conversation once you open it, and keeps it read as you watch', async (t) => {
  const { page, host } = await open(t);
  host.updated[A] = LATER;
  await page.wait(60_000);
  assert.deepEqual(unread(page), ['Alpha']);

  page.navigate(`/conversations/${dashed(A)}`);
  await page.check();
  assert.deepEqual(unread(page), []);

  host.updated[A] = LATEST;
  await page.wait(60_000);
  page.navigate('/apps');
  await page.check();
  assert.deepEqual(unread(page), []);
});

test('keeps a reply you saw read when you leave before the next check, but not a later one', async (t) => {
  const { page, host } = await open(t, { path: `/conversations/${dashed(A)}` });
  // The agent replies while you're there, and you move on within the gap.
  host.updated[A] = new Date(Date.now() - 1000).toISOString();
  page.navigate(`/conversations/${dashed(B)}`);
  page.mutate();
  await page.check();
  await page.wait(60_000);
  assert.deepEqual(unread(page), []);

  // A reply after you left is new.
  page.navigate('/apps');
  page.mutate();
  await flush();
  host.updated[B] = new Date(Date.now() + 1000).toISOString();
  await page.check();
  await page.wait(60_000);
  assert.deepEqual(unread(page), ['Beta']);
});

test('marks the open conversation when it changes while you are away', async (t) => {
  const { page, host } = await open(t, { path: `/conversations/${dashed(A)}` });
  // In another app, with Canvas still on screen.
  page.focused = false;
  host.updated[A] = LATER;
  await page.wait(60_000);
  assert.deepEqual(unread(page), ['Alpha']);

  page.returnToTab();
  await flush();
  assert.deepEqual(unread(page), []);
});

test('shares what you have read with your other windows', async (t) => {
  const { page, host } = await open(t);
  host.updated[A] = LATER;
  host.updated[B] = LATER;
  await page.wait(60_000);
  assert.deepEqual(unread(page), ['Alpha', 'Beta']);

  // Another window opened Beta.
  const state = JSON.parse(page.window.localStorage.getItem(READ));
  state.seen[B] = Date.parse(LATER);
  page.window.localStorage.setItem(READ, JSON.stringify(state));
  page.window.dispatchEvent(new page.window.StorageEvent('storage', { key: READ }));
  assert.deepEqual(unread(page), ['Alpha']);
});

test('forgets what was read when another tab clears storage', async (t) => {
  const { page, host } = await open(t);
  host.updated[A] = LATER;
  await page.wait(60_000);
  assert.deepEqual(unread(page), ['Alpha']);

  await page.clearStorage();
  assert.deepEqual(unread(page), []);
  await page.check();
  await page.wait(60_000);
  assert.equal(page.window.localStorage.getItem(READ), null);
});

test('asks for nothing while off, and forgets what was read when switched off', async (t) => {
  const { page, host } = await open(t, { settings: {} });
  await page.check();
  await page.wait(60_000);
  assert.deepEqual(host.requests, []);

  await page.changeSettings({ unreadMarkers: true });
  host.updated[A] = LATER;
  await page.wait(60_000);
  assert.deepEqual(unread(page), ['Alpha']);

  await page.changeSettings({});
  assert.deepEqual(unread(page), []);
  assert.equal(page.window.localStorage.getItem(READ), null);
});

test('asks for every sidebar conversation each minute, and removes its marks when disabled', async (t) => {
  const { page, host } = await open(t);
  host.updated[B] = LATER;
  await page.wait(10_000);
  assert.deepEqual(unread(page), [], 'not before the minute is up');
  await page.wait(50_000);
  assert.deepEqual(unread(page), ['Beta']);

  page.dispose();
  assert.deepEqual(unread(page), []);
});

test('shares one request with the agent status on each page change', async (t) => {
  const { page, host } = await open(t, {
    path: `/conversations/${dashed(B)}`,
    settings: { unreadMarkers: true, notifications: true },
  });
  const loads = () => host.requests.filter((path) => path.startsWith('/api/conversations?'));
  assert.deepEqual(loads(), [`/api/conversations?ids=${B}&ids=${A}`]);

  await page.check();
  assert.equal(loads().length, 2);
});

test('rests while the tab is hidden, and checks at once when it shows again', async (t) => {
  const { page, host } = await open(t);
  page.hidden = true;
  const requests = host.requests.length;
  host.updated[A] = LATER;
  await page.wait(60_000);
  await page.wait(60_000);
  assert.equal(host.requests.length, requests);

  page.returnToTab();
  await flush();
  assert.equal(host.requests.length, requests + 1);
  assert.deepEqual(unread(page), ['Alpha']);
});

test('remembers only the conversations you read most recently', async (t) => {
  const seen = Object.fromEntries(
    Array.from({ length: 600 }, (_, index) => [`old${index}`, index]),
  );
  const { page } = await open(t, {
    path: `/conversations/${dashed(A)}`,
    before(page) {
      page.window.localStorage.setItem(READ, JSON.stringify({ since: 0, seen }));
    },
  });

  const saved = JSON.parse(page.window.localStorage.getItem(READ)).seen;
  assert.equal(Object.keys(saved).length, 500);
  assert.ok(saved[A]);
  assert.equal(saved.old0, undefined);
});

test('between the minutes, asks only about conversations it does not know yet', async (t) => {
  const { page, host } = await open(t);
  const loads = () => host.requests.filter((path) => path.startsWith('/api/conversations?'));
  const C = 'cccccccccccccccccccccccccccccccc';
  host.updated[C] = EARLIER;
  page.document
    .querySelector('[data-testid="conversation-panel"]')
    .insertAdjacentHTML('beforeend', card(C, 'Gamma'));
  await page.check();

  assert.equal(loads().at(-1), `/api/conversations?ids=${C}`);
});

test('asks once about a card the Agent Server has no time for, e.g. one just deleted', async (t) => {
  const { page, host } = await open(t);
  const C = 'cccccccccccccccccccccccccccccccc';
  const asked = () => host.requests.filter((path) => path.includes(C)).length;
  page.document
    .querySelector('[data-testid="conversation-panel"]')
    .insertAdjacentHTML('beforeend', card(C, 'Gamma'));
  for (let check = 0; check < 4; check++) await page.check();

  assert.equal(asked(), 1);
  assert.deepEqual(unread(page), []);
});

test("doesn't redraw the sidebar as the chat changes", async (t) => {
  const { page } = await open(t);
  let searches = 0;
  const { querySelectorAll } = page.document;
  page.document.querySelectorAll = function (selector) {
    if (selector.includes('conversation-card')) searches += 1;
    return querySelectorAll.call(this, selector);
  };
  page.mutate();
  await flush();

  assert.equal(searches, 0);
});

test('keeps asking about the open conversation between the minutes while it runs', async (t) => {
  const { page, host } = await open(t, { path: `/conversations/${dashed(A)}`, statuses: { [A]: 'running' } });
  host.updated[A] = LATER;
  await page.wait(10_000);

  assert.equal(host.requests.at(-1), `/api/conversations?ids=${A}`);
  page.navigate('/apps');
  await page.check();
  assert.deepEqual(unread(page), [], 'what you saw is read');
});

test('leaves an idle open conversation to the sweep', async (t) => {
  const { page, host } = await open(t, { path: `/conversations/${dashed(A)}` });
  const requests = host.requests.length;
  await page.wait(10_000);
  assert.equal(host.requests.length, requests);

  host.updated[A] = LATER;
  await page.wait(50_000);
  assert.deepEqual(host.requests.slice(requests), [SWEEP]);
  page.navigate('/apps');
  await page.check();
  assert.deepEqual(unread(page), [], 'what you saw is read');
});

test('asks about them all again after a full check fails', async (t) => {
  const { page, host } = await open(t);
  const { request } = host.agentServer;
  let fail = false;
  host.agentServer.request = async (options) => {
    if (fail) {
      host.requests.push(options.path);
      throw new Error('Offline');
    }
    return request(options);
  };
  fail = true;
  await page.wait(60_000);
  fail = false;
  const requests = host.requests.length;
  // The failure doubles the gap before the next check.
  await page.wait(10_000);
  assert.equal(host.requests.length, requests);
  await page.wait(10_000);

  assert.deepEqual(host.requests.slice(requests), [SWEEP]);
});

test('sweeps the sidebar each minute with one search, not by id', async (t) => {
  const { page, host } = await open(t);
  const requests = host.requests.length;
  host.updated[B] = LATER;
  await page.wait(60_000);

  assert.deepEqual(host.requests.slice(requests), [SWEEP]);
  assert.deepEqual(unread(page), ['Beta']);
});

test('pages on while every conversation in the sweep is new', async (t) => {
  const ids = Array.from({ length: 25 }, (_, index) => index.toString(16).padStart(32, 'c'));
  const { page, host } = await open(t, {
    body: `<div data-testid="conversation-panel">${ids.map((id, index) => card(id, `Chat ${index}`)).join('')}</div>`,
    updated: Object.fromEntries(ids.map((id) => [id, EARLIER])),
  });
  for (const id of ids.slice(0, 12)) host.updated[id] = LATER;
  const requests = host.requests.length;
  await page.wait(60_000);

  assert.deepEqual(host.requests.slice(requests), [SWEEP, `${SWEEP}&page_id=10`]);
  assert.equal(unread(page).length, 12);
});

test('stops a sweep after ten pages', async (t) => {
  const ids = Array.from({ length: 150 }, (_, index) => index.toString(16).padStart(32, 'c'));
  const { page, host } = await open(t, {
    body: `<div data-testid="conversation-panel">${ids.map((id, index) => card(id, `Chat ${index}`)).join('')}</div>`,
    updated: Object.fromEntries(ids.map((id) => [id, EARLIER])),
  });
  for (const id of ids) host.updated[id] = LATER;
  const requests = host.requests.length;
  await page.wait(60_000);

  const sweeps = host.requests.slice(requests);
  assert.equal(sweeps.length, 10);
  assert.ok(sweeps.every((path) => path.startsWith(SWEEP)));
});

test('splits a long sidebar into requests of at most 99 ids', async (t) => {
  const ids = Array.from({ length: 119 }, (_, index) => index.toString(16).padStart(32, 'c'));
  const cards = ids.map((id, index) => card(id, `Chat ${index}`)).join('');
  const { page, host } = await open(t, {
    path: `/conversations/${dashed(A)}`,
    head: '<title>My chat</title>',
    body: `<div data-testid="conversation-panel">${cards}${card(A, 'Alpha')}</div>`,
    settings: { unreadMarkers: true, tabStatus: true },
    statuses: { [A]: 'running' },
    updated: Object.fromEntries([...ids, A].map((id) => [id, EARLIER])),
  });
  const loads = () => host.requests.filter((path) => path.startsWith('/api/conversations?'));
  assert.equal(page.document.title, '⏳ My chat');

  host.updated[ids.at(-1)] = LATER;
  await page.wait(60_000);
  assert.deepEqual(unread(page), ['Chat 118']);
  const sizes = loads().map((path) => new URL(path, 'https://agent.test').searchParams.getAll('ids').length);
  assert.ok(sizes.every((size) => size <= 99), `request sizes ${sizes}`);
  assert.ok(sizes.includes(99), 'fills each request');
});

test("doesn't redraw the sidebar on focus while off", async (t) => {
  const { page } = await open(t, { settings: {} });
  let looked = 0;
  for (const card of page.document.querySelectorAll('[data-testid="conversation-card"]')) {
    const query = card.querySelector.bind(card);
    card.querySelector = (selector) => {
      looked += 1;
      return query(selector);
    };
  }
  page.window.dispatchEvent(new page.window.Event('focus'));
  page.document.dispatchEvent(new page.window.Event('visibilitychange'));
  await flush();

  assert.equal(looked, 0);
});
