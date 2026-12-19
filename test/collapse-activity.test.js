import { test } from 'node:test';
import assert from 'node:assert/strict';
import { A, activateExtension, fakeHost, flush, setupPage } from './helpers.js';

// Chat items as Canvas renders them: an event row in its own item, or after
// the agent's message in the same item.
const row = (title, status = '') =>
  `<div class="flex flex-col gap-1.5 my-1 py-1 text-sm w-full"><div class="flex items-center justify-between font-normal text-muted"><div data-testid="generic-event-message-title" class="flex items-center"><span>${title}</span><button type="button" aria-label="Expand"><svg></svg></button></div><div class="flex items-center">${status}</div></div></div>`;
const item = (...children) => `<div>${children.join('')}</div>`;
const message = (text) => `<div class="agent-message">${text}</div>`;
const TIMEOUT =
  '<span class="flex-shrink-0"><svg data-testid="status-icon"></svg></span>';

// Conversation A's chat, before the app starts.
const openChat = (t, items, settings = { collapseActivity: true }) =>
  setupPage(t, {
    url: `https://canvas.test/conversations/${A}`,
    body: `<div data-testid="chat-scroll-container">${items.join('')}</div>`,
    settings,
  });

const chat = (page) => page.document.querySelector('[data-testid="chat-scroll-container"]');
const toggles = (page) => [...page.document.querySelectorAll('[data-extras-thinking]')];
const pulsing = (page) =>
  toggles(page).map((toggle) => toggle.querySelector('span').classList.contains('animate-pulse'));
// What you'd see, top to bottom.
const shown = (page) =>
  [...chat(page).querySelectorAll('[data-testid="generic-event-message-title"], .agent-message, [data-extras-thinking]')]
    .filter((element) => !element.closest('[data-extras-folded]:not([data-extras-shown])'))
    .map((element) => element.textContent.replace(/\s+/g, ' ').trim());

test('folds Running and Reading entries into Thinking, keeping the rest', async (t) => {
  const page = openChat(t, [
    item(message('On it.')),
    item(row('Running <strong>ls</strong>')),
    item(row('Reading <code>README.md</code>')),
    item(row('Editing <code>extension.js</code>')),
    item(message('Let me check the tests.'), row('Running <strong>npm test</strong>')),
    item(row('Ran <strong>npm test</strong>')),
    item(row('Running <strong>sleep 999</strong>', TIMEOUT)),
    item(row('Reading <code>a.js</code>')),
    item(message('All done.')),
  ]);
  await activateExtension(page, fakeHost());

  assert.deepEqual(shown(page), [
    'On it.',
    'Thinking',
    'Editing extension.js',
    'Let me check the tests.',
    'Thinking',
    'Running sleep 999',
    'Thinking',
    'All done.',
  ]);
  assert.ok(page.document.getElementById('openhands-extras-collapse-activity'));
});

test("keeps the chat list's own children as Canvas rendered them", async (t) => {
  const items = [
    item(row('Running <strong>ls</strong>')),
    item(message('Let me check.'), row('Reading <code>a.js</code>')),
    item(row('Running <strong>npm test</strong>')),
    item(message('Done.')),
  ];
  const page = openChat(t, items);
  const before = [...chat(page).children];
  await activateExtension(page, fakeHost());

  assert.deepEqual([...chat(page).children], before);
  assert.equal(toggles(page).length, 2);
  assert.ok(toggles(page).every((toggle) => toggle.parentElement.parentElement === chat(page)));
  assert.deepEqual(shown(page), ['Thinking', 'Let me check.', 'Thinking', 'Done.']);
});

test('expands a Thinking entry to show what it folded, and collapses it again', async (t) => {
  const page = openChat(t, [
    item(row('Running <strong>ls</strong>')),
    item(row('Reading <code>a.js</code>')),
    item(message('Done.')),
  ]);
  await activateExtension(page, fakeHost());
  const [thinking] = toggles(page);
  const button = thinking.querySelector('button');
  const turnedUp = () => thinking.querySelector('svg').classList.contains('rotate-180');
  assert.equal(turnedUp(), false);

  button.click();
  assert.equal(button.getAttribute('aria-expanded'), 'true');
  assert.equal(turnedUp(), true);
  assert.deepEqual(shown(page), ['Running ls', 'Reading a.js', 'Thinking', 'Done.']);

  // It stays open as Canvas re-renders.
  page.mutate();
  await flush();
  assert.deepEqual(shown(page), ['Running ls', 'Reading a.js', 'Thinking', 'Done.']);

  button.click();
  assert.deepEqual(shown(page), ['Thinking', 'Done.']);
});

test('pulses the last Thinking while the open conversation is running', async (t) => {
  const page = openChat(t, [item(message('On it.')), item(row('Running <strong>ls</strong>'))]);
  const host = fakeHost({ statuses: { [A]: 'running' } });
  await activateExtension(page, host);
  assert.deepEqual(shown(page), ['On it.', 'Thinking']);
  assert.deepEqual(pulsing(page), [true]);

  // The next event joins the same stretch, whose toggle moves into it.
  chat(page).insertAdjacentHTML('beforeend', item(row('Reading <code>a.js</code>')));
  await flush();
  assert.equal(chat(page).lastElementChild.lastElementChild, toggles(page)[0]);
  assert.equal(toggles(page).length, 1);

  // A message from the agent ends the stretch, which stays as history.
  chat(page).insertAdjacentHTML('beforeend', item(message('Found it.')));
  await flush();
  assert.deepEqual(shown(page), ['On it.', 'Thinking', 'Found it.']);
  assert.deepEqual(pulsing(page), [false]);

  // As does the run ending.
  chat(page).insertAdjacentHTML('beforeend', item(row('Running <strong>git status</strong>')));
  await flush();
  assert.deepEqual(pulsing(page), [false, true]);
  host.statuses[A] = 'finished';
  await page.check();
  assert.deepEqual(pulsing(page), [false, false]);
});

test("uses Canvas's translations for the page's language", async (t) => {
  const page = openChat(t, [
    item(row('Führt <strong>ls</strong> aus')),
    item(row('Running <strong>ls</strong>')),
  ]);
  page.document.documentElement.lang = 'de';
  const fetched = [];
  globalThis.fetch = async (url) => {
    fetched.push(url);
    return {
      ok: true,
      json: async () => ({
        ACTION_MESSAGE$RUN: 'Führt <cmd>{{command}}</cmd> aus',
        THINKING$TITLE: 'Denkt nach',
      }),
    };
  };
  await activateExtension(page, fakeHost());
  await flush();

  assert.deepEqual(fetched, ['https://canvas.test/locales/de/openhands.json']);
  // English stays the fallback for titles German doesn't translate.
  assert.deepEqual(shown(page), ['Denkt nach']);
});

test('keeps English for translations that are not text', async (t) => {
  const page = openChat(t, [item(row('Running <strong>ls</strong>'))]);
  page.document.documentElement.lang = 'de';
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ ACTION_MESSAGE$RUN: { one: 'Führt aus' }, THINKING$TITLE: 7 }),
  });
  await activateExtension(page, fakeHost());
  await flush();
  assert.deepEqual(shown(page), ['Thinking']);

  page.document.documentElement.lang = 'fr';
  globalThis.fetch = async () => ({ ok: true, json: async () => null });
  page.mutate();
  await flush();
  assert.deepEqual(shown(page), ['Thinking']);
});

test("fetches translations under Canvas's base path", async (t) => {
  const page = openChat(t, [item(row('Running <strong>ls</strong>'))]);
  page.document.documentElement.lang = 'fr';
  page.window.__reactRouterContext = { basename: '/canvas/' };
  await activateExtension(page, fakeHost());
  await flush();

  assert.deepEqual(page.fetched, ['https://canvas.test/canvas/locales/fr/openhands.json']);
});

test('leaves the chat alone while off, and restores it when disabled', async (t) => {
  const page = openChat(t, [item(row('Running <strong>ls</strong>'))], {});
  await activateExtension(page, fakeHost());
  assert.deepEqual(shown(page), ['Running ls']);

  await page.changeSettings({ collapseActivity: true });
  toggles(page)[0].querySelector('button').click();
  assert.deepEqual(shown(page), ['Running ls', 'Thinking']);

  await page.changeSettings({});
  assert.deepEqual(shown(page), ['Running ls']);
  assert.equal(page.document.querySelector('[data-extras-folded], [data-extras-shown]'), null);
  assert.equal(page.document.getElementById('openhands-extras-collapse-activity'), null);
});

test('a second copy of the app stops the first, rather than fighting it', async (t) => {
  const page = openChat(t, [
    item(row('Running <strong>ls</strong>')),
    item(message('Done.')),
  ]);
  const first = await activateExtension(page, fakeHost());
  // A fresh copy of the module, as Canvas imports one per activation.
  const { activate } = await import(`../extension.js?second=${Date.now()}`);
  const second = activate(fakeHost());
  page.mutate();
  await flush();

  assert.equal(toggles(page).length, 1);
  assert.deepEqual(shown(page), ['Thinking', 'Done.']);
  first();
  assert.equal(toggles(page).length, 1, "the first copy's late dispose leaves the second alone");
  second();
  second();
  assert.equal(toggles(page).length, 0);
});

test('a translation that arrives after disabling changes nothing', async (t) => {
  const page = openChat(t, [item(row('Führt <strong>ls</strong> aus'))]);
  page.document.documentElement.lang = 'de';
  let release;
  globalThis.fetch = () =>
    new Promise((resolve) => {
      release = () =>
        resolve({
          ok: true,
          json: async () => ({ ACTION_MESSAGE$RUN: 'Führt <cmd>{{command}}</cmd> aus' }),
        });
    });
  const dispose = await activateExtension(page, fakeHost());
  dispose();
  release();
  await flush();

  assert.equal(toggles(page).length, 0);
  assert.equal(page.document.querySelector('[data-extras-folded]'), null);
  assert.equal(page.document.getElementById('openhands-extras-collapse-activity'), null);
});

test("leaves rows alone when Canvas's markup doesn't have their wrapper", async (t) => {
  const page = openChat(t, [
    // The title's grandparent is the chat, or the item itself.
    '<div><div data-testid="generic-event-message-title"><span>Running ls</span></div></div>',
    '<div><div><div data-testid="generic-event-message-title"><span>Reading a.js</span></div></div></div>',
    item(message('Done.')),
  ]);
  await activateExtension(page, fakeHost());

  assert.equal(page.document.querySelector('[data-extras-folded]'), null);
  assert.equal(toggles(page).length, 0);
  assert.deepEqual(shown(page), ['Running ls', 'Reading a.js', 'Done.']);
});

test('the Thinking toggle has a focus ring and a pulse that respects reduced motion', async (t) => {
  const page = openChat(t, [item(row('Running <strong>ls</strong>'))]);
  await activateExtension(page, fakeHost({ statuses: { [A]: 'running' } }));
  const [thinking] = toggles(page);
  const button = thinking.querySelector('button');
  for (const name of ['focus-visible:outline-2', 'focus-visible:outline-offset-2', 'focus-visible:outline-focus']) {
    assert.ok(button.classList.contains(name), name);
  }
  const label = thinking.querySelector('span');
  assert.deepEqual(
    ['animate-pulse', 'motion-reduce:animate-none'].map((name) => label.classList.contains(name)),
    [true, true],
  );
});

test('reads rows again when the language changes, and finds a new chat', async (t) => {
  const page = openChat(t, [item(row('Führt <strong>ls</strong> aus'))]);
  await activateExtension(page, fakeHost());
  assert.deepEqual(shown(page), ['Führt ls aus']);

  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ ACTION_MESSAGE$RUN: 'Führt <cmd>{{command}}</cmd> aus' }),
  });
  page.document.documentElement.lang = 'de';
  page.mutate();
  await flush();
  assert.deepEqual(shown(page), ['Thinking']);

  // Canvas mounts a new chat, as when you open another conversation.
  const next = page.document.createElement('div');
  next.setAttribute('data-testid', 'chat-scroll-container');
  next.innerHTML = item(row('Running <strong>pwd</strong>')) + item(message('Done.'));
  chat(page).replaceWith(next);
  page.mutate();
  await flush();
  assert.deepEqual(shown(page), ['Thinking', 'Done.']);
});

test('one feature failing to clean up still lets the rest clean up', async (t) => {
  const page = openChat(t, [item(row('Running <strong>ls</strong>'))], {
    collapseActivity: true,
    tabStatus: true,
  });
  const host = fakeHost({ statuses: { [A]: 'waiting_for_confirmation' } });
  const dispose = await activateExtension(page, host);
  assert.equal(page.badge, 1);
  assert.equal(toggles(page).length, 1);

  // The agent status, before it, fails to clean up.
  const remove = page.window.removeEventListener.bind(page.window);
  page.window.removeEventListener = (type, ...rest) => {
    if (type === 'pagehide') throw new Error('Cleanup broke');
    remove(type, ...rest);
  };
  assert.throws(dispose, /Cleanup broke/);
  assert.equal(toggles(page).length, 0);
  assert.equal(page.document.getElementById('openhands-extras-collapse-activity'), null);
});

test('reads again only the chat items that change', async (t) => {
  const page = openChat(t, [
    item(row('Running <strong>ls</strong>')),
    item(message('Let me check.')),
  ]);
  await activateExtension(page, fakeHost());
  const [first, second] = chat(page).children;
  const reads = new Map([[first, 0], [second, 0]]);
  for (const element of [first, second]) {
    const query = element.querySelectorAll.bind(element);
    element.querySelectorAll = (selector) => {
      reads.set(element, reads.get(element) + 1);
      return query(selector);
    };
  }

  // A change elsewhere on the page doesn't read the chat at all.
  page.mutate();
  await flush();
  assert.deepEqual([reads.get(first), reads.get(second)], [0, 0]);

  second.insertAdjacentHTML('beforeend', row('Reading <code>a.js</code>'));
  await flush();
  assert.equal(reads.get(first), 0);
  assert.ok(reads.get(second) > 0);
  assert.deepEqual(shown(page), ['Thinking', 'Let me check.', 'Thinking']);
});

test('waits for a hidden tab to show again before folding new entries', async (t) => {
  const page = openChat(t, [item(message('On it.'))]);
  await activateExtension(page, fakeHost());
  page.hidden = true;
  chat(page).insertAdjacentHTML('beforeend', item(row('Running <strong>ls</strong>')));
  await flush();
  assert.deepEqual(shown(page), ['On it.', 'Running ls']);

  page.returnToTab();
  await flush();
  assert.deepEqual(shown(page), ['On it.', 'Thinking']);
});

test('reads again the items that changed while the tab was hidden', async (t) => {
  const page = openChat(t, [item(message('On it.')), item(message('Next.'))]);
  await activateExtension(page, fakeHost());
  page.hidden = true;
  chat(page).firstElementChild.insertAdjacentHTML('beforeend', row('Running <strong>ls</strong>'));
  await flush();

  page.returnToTab();
  await flush();
  assert.deepEqual(shown(page), ['On it.', 'Thinking', 'Next.']);
});
