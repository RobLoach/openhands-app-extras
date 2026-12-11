import { test } from 'node:test';
import assert from 'node:assert/strict';
import { A, B, flush, start } from './helpers.js';

// The sidebar's conversations and the message box, as Canvas renders them.
const card = (id) =>
  `<a href="/conversations/${id}?backend=local"><div data-testid="conversation-card"></div></a>`;
const BODY = `${card(A)}${card(B)}<div data-testid="chat-input" contenteditable="true" tabindex="0"></div><textarea></textarea>`;
const ON = { keyboardShortcuts: true };

function press(page, key, options = {}, target = page.document.body) {
  const event = new page.window.KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...options,
  });
  target.dispatchEvent(event);
  return event;
}
const help = (page) => page.document.getElementById('openhands-extras-shortcuts');
const dialog = (page) => page.document.getElementById('openhands-extras-dialog');
const yes = (page) => dialog(page).querySelector('[data-testid="extras-dialog-confirm"]');
const no = (page) => dialog(page).querySelector('[data-testid="extras-dialog-cancel"]');
const noConfirm = (page) => {
  page.window.confirm = () => assert.fail('no browser confirm');
  page.window.alert = () => assert.fail('no browser alert');
};

test('Keyboard shortcuts are off by default', async (t) => {
  const { page, host } = await start(t, { body: BODY });
  press(page, '?');
  press(page, 'ArrowDown', { altKey: true });

  assert.equal(help(page), null);
  assert.deepEqual(host.navigations, []);
});

test('? lists the shortcuts, and Esc closes the list', async (t) => {
  const { page } = await start(t, { body: BODY, settings: ON });
  assert.ok(press(page, '?').defaultPrevented);
  const dialog = help(page).querySelector('[role="dialog"]');
  assert.equal(dialog.getAttribute('aria-modal'), 'true');
  assert.match(dialog.textContent, /Focus the message box/);
  assert.equal(page.document.activeElement, dialog.querySelector('button'));

  press(page, 'Escape', {}, page.document.activeElement);
  assert.equal(help(page), null);
});

test('/ focuses the message box', async (t) => {
  const { page } = await start(t, { body: BODY, settings: ON });
  press(page, '/');

  assert.equal(
    page.document.activeElement,
    page.document.querySelector('[data-testid="chat-input"]'),
  );
});

test('Alt+↑ and Alt+↓ open the previous and next conversation', async (t) => {
  const { page, host } = await start(t, {
    path: `/conversations/${B}`,
    body: BODY,
    settings: ON,
  });
  press(page, 'ArrowUp', { altKey: true });
  press(page, 'ArrowDown', { altKey: true });

  // By the sidebar's own link, which carries the backend.
  assert.deepEqual(host.navigations, [`/conversations/${A}?backend=local`]);
});

test('Alt+↑, Alt+↓ and Alt+N work from the message box too', async (t) => {
  const { page, host } = await start(t, {
    path: `/conversations/${A}`,
    body: BODY,
    settings: ON,
  });
  const composer = page.document.querySelector('[data-testid="chat-input"]');
  assert.ok(press(page, 'ArrowDown', { altKey: true }, composer).defaultPrevented);
  assert.ok(press(page, 'n', { altKey: true, code: 'KeyN' }, composer).defaultPrevented);

  assert.deepEqual(host.navigations, [`/conversations/${B}?backend=local`, '/conversations']);
});

test("On a Mac, ⌥N still types its dead key in the message box", async (t) => {
  const { page, host } = await start(t, {
    path: `/conversations/${A}`,
    body: BODY,
    settings: ON,
  });
  Object.defineProperty(page.window.navigator, 'platform', { value: 'MacIntel' });
  const composer = page.document.querySelector('[data-testid="chat-input"]');
  assert.equal(press(page, 'Dead', { altKey: true, code: 'KeyN' }, composer).defaultPrevented, false);

  assert.deepEqual(host.navigations, []);
});

test("Alt+J presses Canvas's button down to the latest message, from the message box too", async (t) => {
  const { page } = await start(t, {
    path: `/conversations/${A}`,
    body: `${BODY}<button data-testid="scroll-to-bottom"></button>`,
    settings: ON,
  });
  let clicks = 0;
  page.document.querySelector('[data-testid="scroll-to-bottom"]').addEventListener('click', () => (clicks += 1));
  const composer = page.document.querySelector('[data-testid="chat-input"]');
  assert.ok(press(page, 'j', { altKey: true, code: 'KeyJ' }).defaultPrevented);
  assert.ok(press(page, 'j', { altKey: true, code: 'KeyJ' }, composer).defaultPrevented);

  assert.equal(clicks, 2);
});

test('Alt+J is left alone at the latest message, and to a Mac\'s ∆ in the message box', async (t) => {
  const { page } = await start(t, { path: `/conversations/${A}`, body: BODY, settings: ON });
  assert.equal(press(page, 'j', { altKey: true, code: 'KeyJ' }).defaultPrevented, false);

  page.document.body.insertAdjacentHTML('beforeend', '<button data-testid="scroll-to-bottom"></button>');
  Object.defineProperty(page.window.navigator, 'platform', { value: 'MacIntel' });
  const composer = page.document.querySelector('[data-testid="chat-input"]');
  assert.equal(press(page, '∆', { altKey: true, code: 'KeyJ' }, composer).defaultPrevented, false);
});

test('Alt+N starts a new chat, on any keyboard layout', async (t) => {
  const { page, host } = await start(t, { body: BODY, settings: ON });
  // As on a Mac, where ⌥N types a dead key.
  press(page, 'Dead', { altKey: true, code: 'KeyN' });

  assert.deepEqual(host.navigations, ['/conversations']);
});

test('Alt+Delete asks in a dialog like Canvas\'s, with focus on Yes', async (t) => {
  const { page, host } = await start(t, {
    path: `/conversations/${A}`,
    body: BODY,
    settings: ON,
  });
  noConfirm(page);
  assert.ok(press(page, 'Delete', { altKey: true }).defaultPrevented);
  await flush();

  const root = dialog(page);
  assert.equal(root.getAttribute('role'), 'alertdialog');
  assert.equal(root.getAttribute('aria-modal'), 'true');
  assert.equal(page.document.getElementById(root.getAttribute('aria-labelledby')).textContent, 'Delete this chat?');
  assert.equal(page.document.getElementById(root.getAttribute('aria-describedby')).textContent, "This can't be undone.");
  assert.equal(yes(page).textContent, 'Yes');
  assert.equal(no(page).textContent, 'No');
  assert.match(yes(page).className, /bg-feedback-error/);
  assert.equal(page.document.activeElement, yes(page));
  assert.deepEqual(host.requests, []);
});

test('Alt+Delete deletes the open conversation on Yes, and opens the next one', async (t) => {
  const { page, host } = await start(t, {
    path: `/conversations/${A}`,
    body: BODY,
    settings: ON,
  });
  noConfirm(page);
  press(page, 'Delete', { altKey: true });
  yes(page).click();
  await flush();

  assert.equal(dialog(page), null);
  assert.deepEqual(host.requests, [`/api/conversations/${A}`]);
  assert.deepEqual(host.navigations, [`/conversations/${B}?backend=local`]);
});

test('Alt+Delete opens the one before when the last is deleted', async (t) => {
  const { page, host } = await start(t, {
    path: `/conversations/${B}`,
    body: BODY,
    settings: ON,
  });
  press(page, 'Delete', { altKey: true });
  yes(page).click();
  await flush();

  assert.deepEqual(host.requests, [`/api/conversations/${B}`]);
  assert.deepEqual(host.navigations, [`/conversations/${A}?backend=local`]);
});

test('Alt+Delete starts a new chat when the only one is deleted', async (t) => {
  const { page, host } = await start(t, {
    path: `/conversations/${A}`,
    body: card(A),
    settings: ON,
  });
  press(page, 'Delete', { altKey: true });
  yes(page).click();
  await flush();

  assert.deepEqual(host.requests, [`/api/conversations/${A}`]);
  assert.deepEqual(host.navigations, ['/conversations']);
});

test('Alt+Delete keeps the conversation on No, Esc or a click outside', async (t) => {
  const { page, host } = await start(t, {
    path: `/conversations/${A}`,
    body: BODY,
    settings: ON,
  });
  noConfirm(page);
  const composer = page.document.querySelector('[data-testid="chat-input"]');
  composer.focus();
  press(page, 'Delete', { altKey: true }, composer);
  no(page).click();
  assert.equal(dialog(page), null);
  assert.equal(page.document.activeElement, composer, 'focus goes back');

  press(page, 'Delete', { altKey: true });
  press(page, 'Escape', {}, page.document.activeElement);
  assert.equal(dialog(page), null);

  press(page, 'Delete', { altKey: true });
  dialog(page).firstElementChild.click();
  assert.equal(dialog(page), null);
  await flush();

  assert.deepEqual(host.requests, []);
  assert.deepEqual(host.navigations, []);
});

test("Extras' shortcuts don't run while the dialog is open", async (t) => {
  const { page, host } = await start(t, {
    path: `/conversations/${A}`,
    body: BODY,
    settings: ON,
  });
  noConfirm(page);
  press(page, 'Delete', { altKey: true });
  const first = dialog(page);
  press(page, 'ArrowDown', { altKey: true }, page.document.activeElement);
  press(page, '?', {}, page.document.activeElement);
  press(page, 'Dead', { altKey: true, code: 'KeyN' }, page.document.activeElement);
  press(page, 'Delete', { altKey: true }, page.document.activeElement);
  await flush();

  assert.equal(help(page), null);
  assert.equal(dialog(page), first, 'no second dialog');
  assert.equal(page.document.querySelectorAll('[role="alertdialog"]').length, 1);
  assert.deepEqual(host.navigations, []);
  assert.deepEqual(host.requests, []);

  // Tab and the arrow keys stay on its buttons.
  for (const [key, options] of [
    ['Tab', {}],
    ['Tab', { shiftKey: true }],
    ['ArrowLeft', {}],
    ['ArrowRight', {}],
    ['ArrowUp', {}],
    ['ArrowDown', {}],
  ]) {
    const other = page.document.activeElement === yes(page) ? no(page) : yes(page);
    assert.ok(press(page, key, options, page.document.activeElement).defaultPrevented);
    assert.equal(page.document.activeElement, other, key);
  }
});

test('Shift+Tab goes back round the buttons, and Alt+← is left to the browser', async (t) => {
  const { page } = await start(t, { path: `/conversations/${A}`, body: BODY, settings: ON });
  noConfirm(page);
  press(page, 'Delete', { altKey: true });

  // From the dialog itself, Tab goes to the first button and Shift+Tab to the last.
  dialog(page).focus();
  assert.ok(press(page, 'Tab', {}, dialog(page)).defaultPrevented);
  assert.equal(page.document.activeElement, no(page));
  dialog(page).focus();
  assert.ok(press(page, 'Tab', { shiftKey: true }, dialog(page)).defaultPrevented);
  assert.equal(page.document.activeElement, yes(page));
  assert.ok(press(page, 'Tab', { shiftKey: true }, yes(page)).defaultPrevented);
  assert.equal(page.document.activeElement, no(page));

  for (const modifier of ['altKey', 'ctrlKey', 'metaKey']) {
    assert.ok(!press(page, 'ArrowLeft', { [modifier]: true }, no(page)).defaultPrevented, modifier);
    assert.equal(page.document.activeElement, no(page), modifier);
  }
  assert.ok(dialog(page));
});

test('the page behind the dialog is inert while it is open', async (t) => {
  const { page, host } = await start(t, { path: `/conversations/${A}`, body: BODY, settings: ON });
  noConfirm(page);
  const already = page.document.createElement('div');
  already.setAttribute('inert', '');
  page.document.body.append(already);
  const others = () => [...page.document.body.children].filter((element) => element !== dialog(page));
  const before = others();

  press(page, 'Delete', { altKey: true });
  assert.ok(others().length > 1);
  for (const element of others()) assert.ok(element.hasAttribute('inert'), element.outerHTML);
  assert.ok(!dialog(page).hasAttribute('inert'));

  press(page, 'Escape', {}, page.document.activeElement);
  assert.equal(dialog(page), null);
  assert.deepEqual(
    before.map((element) => element.hasAttribute('inert')),
    before.map((element) => element === already),
  );

  // A dialog that replaces another leaves the page as the first found it.
  let fail;
  const request = host.agentServer.request;
  host.agentServer.request = (options) =>
    options.method === 'DELETE'
      ? new Promise((resolve, reject) => (fail = () => reject(new Error('Not Found'))))
      : request(options);
  press(page, 'Delete', { altKey: true });
  yes(page).click();
  press(page, 'Delete', { altKey: true });
  fail();
  await flush();
  assert.match(dialog(page).textContent, /Couldn't delete/);
  for (const element of others()) assert.ok(element.hasAttribute('inert'), element.outerHTML);
  press(page, 'Escape', {}, page.document.activeElement);
  assert.equal(dialog(page), null);
  for (const element of page.document.body.children) {
    assert.equal(element.hasAttribute('inert'), element === already, element.outerHTML);
  }
});

test('the page behind the shortcuts list is inert while it is open', async (t) => {
  const { page } = await start(t, { body: BODY, settings: ON });
  const already = page.document.createElement('div');
  already.setAttribute('inert', '');
  page.document.body.append(already);
  const others = () => [...page.document.body.children].filter((element) => element !== help(page));

  press(page, '?');
  assert.ok(others().length > 1);
  for (const element of others()) assert.ok(element.hasAttribute('inert'), element.outerHTML);
  assert.ok(!help(page).hasAttribute('inert'));

  press(page, 'Escape', {}, page.document.activeElement);
  assert.equal(help(page), null);
  for (const element of page.document.body.children) {
    assert.equal(element.hasAttribute('inert'), element === already, element.outerHTML);
  }
});

test('Alt+Delete deletes on Enter, as Yes has focus', async (t) => {
  const { page, host } = await start(t, {
    path: `/conversations/${A}`,
    body: BODY,
    settings: ON,
  });
  noConfirm(page);
  press(page, 'Delete', { altKey: true });
  // The browser presses the focused button, as jsdom doesn't.
  const enter = press(page, 'Enter', {}, page.document.activeElement);
  assert.equal(enter.defaultPrevented, false);
  page.document.activeElement.click();
  await flush();

  assert.deepEqual(host.requests, [`/api/conversations/${A}`]);
  assert.deepEqual(host.navigations, [`/conversations/${B}?backend=local`]);
});

test('the dialog goes when Keyboard shortcuts is switched off', async (t) => {
  const { page, host } = await start(t, {
    path: `/conversations/${A}`,
    body: BODY,
    settings: ON,
  });
  press(page, 'Delete', { altKey: true });
  await page.changeSettings({});
  assert.equal(dialog(page), null);
  await flush();
  assert.deepEqual(host.requests, []);
});

test("Alt+Delete says when it couldn't delete the conversation, and stays put", async (t) => {
  const { page, host } = await start(t, {
    path: `/conversations/${A}`,
    body: BODY,
    settings: ON,
  });
  const rejections = [];
  const onRejection = (reason) => rejections.push(reason);
  process.on('unhandledRejection', onRejection);
  t.after(() => process.off('unhandledRejection', onRejection));
  const request = host.agentServer.request;
  host.agentServer.request = async (options) => {
    if (options.method === 'DELETE') throw Object.assign(new Error('Not Found'), { status: 404 });
    return request(options);
  };
  const errors = t.mock.method(console, 'error', () => {});
  noConfirm(page);
  press(page, 'Delete', { altKey: true });
  yes(page).click();
  await flush();

  // In the same dialog, with just an OK.
  const root = dialog(page);
  assert.equal(page.document.getElementById(root.getAttribute('aria-labelledby')).textContent, "Couldn't delete this chat");
  assert.equal(yes(page), null);
  assert.equal(no(page).textContent, 'OK');
  assert.equal(page.document.activeElement, no(page));
  press(page, 'Tab', {}, page.document.activeElement);
  press(page, 'ArrowRight', {}, page.document.activeElement);
  assert.equal(page.document.activeElement, no(page));
  no(page).click();
  assert.equal(dialog(page), null);
  assert.deepEqual(host.navigations, []);
  assert.deepEqual(rejections, []);
  assert.equal(errors.mock.callCount(), 0, 'handled, so not logged');
});

test('logs a shortcut that fails, as it throws or rejects', async (t) => {
  const { page, host } = await start(t, {
    path: `/conversations/${A}`,
    body: BODY,
    settings: ON,
  });
  const rejections = [];
  const onRejection = (reason) => rejections.push(reason);
  process.on('unhandledRejection', onRejection);
  t.after(() => process.off('unhandledRejection', onRejection));
  const errors = t.mock.method(console, 'error', () => {});
  const failure = new Error('Navigation failed');
  host.navigate = () => {
    throw failure;
  };
  // Alt+N throws as it runs; Alt+Delete rejects after the delete.
  press(page, 'Dead', { altKey: true, code: 'KeyN' });
  press(page, 'Delete', { altKey: true });
  yes(page).click();
  await flush();

  assert.deepEqual(host.requests, [`/api/conversations/${A}`]);
  assert.deepEqual(
    errors.mock.calls.map(({ arguments: [, error] }) => error),
    [failure, failure],
  );
  assert.match(errors.mock.calls[0].arguments[0], /^Extras: /);
  assert.deepEqual(rejections, []);
});

test('Alt+Delete works from the message box too', async (t) => {
  const { page, host } = await start(t, {
    path: `/conversations/${A}`,
    body: BODY,
    settings: ON,
  });
  const composer = page.document.querySelector('[data-testid="chat-input"]');
  assert.ok(press(page, 'Delete', { altKey: true }, composer).defaultPrevented);
  yes(page).click();
  await flush();
  assert.deepEqual(host.requests, [`/api/conversations/${A}`]);
  assert.deepEqual(host.navigations, [`/conversations/${B}?backend=local`]);
});

test('Alt+Delete does nothing without an open conversation', async (t) => {
  const { page, host } = await start(t, { body: BODY, settings: ON });
  assert.equal(press(page, 'Delete', { altKey: true }).defaultPrevented, false);
  await flush();
  assert.equal(dialog(page), null);
  assert.deepEqual(host.requests, []);
});

test('leaves keys typed into a field, and ones Canvas handled, alone', async (t) => {
  const { page } = await start(t, { body: BODY, settings: ON });
  const field = page.document.querySelector('textarea');
  assert.equal(press(page, '?', {}, field).defaultPrevented, false);
  assert.equal(press(page, '?', {}, page.document.querySelector('[contenteditable]')).defaultPrevented, false);

  const handled = new page.window.KeyboardEvent('keydown', { key: '?', bubbles: true, cancelable: true });
  handled.preventDefault();
  page.document.body.dispatchEvent(handled);
  assert.equal(help(page), null);
});

test("leaves Alt keys to fields other than the message box, e.g. a select's Alt+↓", async (t) => {
  const { page, host } = await start(t, {
    path: `/conversations/${A}`,
    body: `${BODY}<select><option>Default</option></select>`,
    settings: ON,
  });
  for (const field of ['select', 'textarea']) {
    const target = page.document.querySelector(field);
    for (const key of ['ArrowDown', 'ArrowUp', 'Delete']) {
      assert.equal(press(page, key, { altKey: true }, target).defaultPrevented, false, `${field} ${key}`);
    }
  }
  await flush();
  assert.deepEqual(host.navigations, []);
  assert.equal(dialog(page), null);

  // The message box still moves on.
  press(page, 'ArrowDown', { altKey: true }, page.document.querySelector('[data-testid="chat-input"]'));
  assert.equal(host.navigations.length, 1);
});

test('closes the list when switched off', async (t) => {
  const { page } = await start(t, { body: BODY, settings: ON });
  press(page, '?');
  await page.changeSettings({});

  assert.equal(help(page), null);
  press(page, '?');
  assert.equal(help(page), null);
});

test("leaves keys to Canvas's own dialogs, and to fields like the settings switches", async (t) => {
  const { page, host } = await start(t, {
    body: `${BODY}<input type="checkbox" role="switch">`,
    settings: ON,
  });
  press(page, '?', {}, page.document.querySelector('[role="switch"]'));
  assert.ok(help(page), 'a switch is no text field');
  press(page, 'Escape');

  page.document.body.insertAdjacentHTML('beforeend', '<div role="dialog" aria-modal="true"></div>');
  press(page, '?');
  press(page, 'ArrowDown', { altKey: true });
  assert.equal(help(page), null);
  assert.deepEqual(host.navigations, []);
});

test('the list keeps keys from Canvas while open, without blocking the browser', async (t) => {
  const { page } = await start(t, { body: BODY, settings: ON });
  const heard = [];
  page.window.document.addEventListener('keydown', (event) => heard.push(event.key));
  press(page, '?');

  const find = press(page, 'f', { ctrlKey: true }, page.document.activeElement);
  assert.equal(find.defaultPrevented, false);
  assert.deepEqual(heard, ['?'], 'only the key that opened it');
});

test('/ is left to the browser where there is no message box', async (t) => {
  const { page } = await start(t, { body: '', settings: ON });
  assert.equal(press(page, '/').defaultPrevented, false);
});

test('Alt+Shift+↓ opens the next conversation that needs you, from the message box too', async (t) => {
  const { page, host } = await start(t, {
    path: `/conversations/${A}`,
    body: BODY,
    settings: ON,
    statuses: { [A]: 'idle', [B]: 'waiting_for_confirmation' },
  });
  const composer = page.document.querySelector('[data-testid="chat-input"]');
  assert.ok(press(page, 'ArrowDown', { altKey: true, shiftKey: true }, composer).defaultPrevented);
  await flush();

  assert.deepEqual(host.navigations, [`/conversations/${B}?backend=local`]);
  const asked = host.requests.filter((path) => !path.includes('/count'));
  assert.deepEqual(asked, ['/api/conversations/search?status=waiting_for_confirmation&limit=100']);
  assert.ok(!host.requests.some((path) => path.includes('?ids=')), 'no batch load');
});

test('Alt+Shift+↓ searches once while held, and once at a time', async (t) => {
  const { page, host } = await start(t, {
    path: `/conversations/${A}`,
    body: BODY,
    settings: ON,
    statuses: { [A]: 'idle', [B]: 'waiting_for_confirmation' },
  });
  const searches = () => host.requests.filter((path) => path.includes('/search')).length;
  // Held down, the key repeats.
  press(page, 'ArrowDown', { altKey: true, shiftKey: true });
  for (let repeat = 0; repeat < 5; repeat++) {
    press(page, 'ArrowDown', { altKey: true, shiftKey: true, repeat: true });
  }
  // Pressed again before the first search answers.
  press(page, 'ArrowDown', { altKey: true, shiftKey: true });
  await flush();
  assert.equal(searches(), 1);
  assert.equal(host.navigations.length, 1);

  // Once it's answered, another press searches again.
  press(page, 'ArrowDown', { altKey: true, shiftKey: true });
  await flush();
  assert.equal(searches(), 2);
});

test('Alt+N, F2 and Alt+Delete run once while held, but keep their repeats from Canvas', async (t) => {
  const { page, host } = await start(t, {
    path: `/conversations/${A}`,
    body: BODY,
    settings: ON,
  });
  noConfirm(page);
  // Held down, the key repeats.
  press(page, 'Dead', { altKey: true, code: 'KeyN' });
  assert.ok(press(page, 'Dead', { altKey: true, code: 'KeyN', repeat: true }).defaultPrevented);
  assert.deepEqual(host.navigations, ['/conversations']);

  // A title that stays put, to count the double-clicks that rename it.
  const title = page.document.createElement('div');
  title.dataset.testid = 'conversation-name-title';
  let renames = 0;
  title.addEventListener('dblclick', () => renames++);
  page.document.body.prepend(title);
  press(page, 'F2');
  assert.ok(press(page, 'F2', { repeat: true }).defaultPrevented);
  await flush();
  assert.equal(renames, 1);

  // Still held once the dialog is answered.
  press(page, 'Delete', { altKey: true });
  no(page).click();
  assert.ok(press(page, 'Delete', { altKey: true, repeat: true }).defaultPrevented);
  await flush();
  assert.equal(dialog(page), null);
  assert.deepEqual(host.requests, []);
});

test('Alt+Shift+↓ wraps round to the top for one that needs you', async (t) => {
  const { page, host } = await start(t, {
    path: `/conversations/${B}`,
    body: BODY,
    settings: ON,
    statuses: { [A]: 'waiting_for_confirmation', [B]: 'idle' },
  });
  press(page, 'ArrowDown', { altKey: true, shiftKey: true });
  await flush();

  assert.deepEqual(host.navigations, [`/conversations/${A}?backend=local`]);
});

test('Alt+Shift+↓ falls back to an unread conversation, and stays put without one', async (t) => {
  const { page, host } = await start(t, {
    path: `/conversations/${B}`,
    body: BODY,
    settings: ON,
  });
  press(page, 'ArrowDown', { altKey: true, shiftKey: true });
  await flush();
  assert.deepEqual(host.navigations, []);

  page.document.querySelector('[data-testid="conversation-card"]').insertAdjacentHTML(
    'beforeend',
    '<span data-extras-unread></span>',
  );
  press(page, 'ArrowDown', { altKey: true, shiftKey: true });
  await flush();
  assert.deepEqual(host.navigations, [`/conversations/${A}?backend=local`]);
});

test("lists Canvas's own approve and reject shortcuts", async (t) => {
  const { page } = await start(t, { body: BODY, settings: ON });
  press(page, '?');

  assert.match(help(page).textContent, /Approve the agent's pending action/);
  assert.match(help(page).textContent, /Reject the agent's pending action/);
});

test('a dialog that replaces another takes its keys over', async (t) => {
  const { page, host } = await start(t, { path: `/conversations/${A}`, body: BODY, settings: ON });
  // The first delete hangs, then fails while you're asked again.
  let fail;
  const request = host.agentServer.request;
  host.agentServer.request = (options) =>
    options.method === 'DELETE'
      ? new Promise((resolve, reject) => (fail = () => reject(new Error('Not Found'))))
      : request(options);
  noConfirm(page);
  press(page, 'Delete', { altKey: true });
  yes(page).click();
  press(page, 'Delete', { altKey: true });
  fail();
  await flush();
  assert.match(dialog(page).textContent, /Couldn't delete/);

  // Esc closes the dialog on screen, rather than the one it replaced.
  press(page, 'Escape', {}, page.document.activeElement);
  assert.equal(dialog(page), null);
});

// Holds the requests matching a path until the test answers them.
function holdRequests(host, matches) {
  const held = [];
  const request = host.agentServer.request;
  host.agentServer.request = (options) =>
    matches(options)
      ? new Promise((resolve, reject) => held.push({ resolve, reject }))
      : request(options);
  return held;
}
const isDelete = (options) => options.method === 'DELETE';
const isSearch = (options) => options.path.includes('/search');
// Disposing the app, or switching Keyboard shortcuts off.
const STOPS = {
  disposed: (page) => page.dispose(),
  'switched off': (page) => page.changeSettings({}),
};

for (const [stop, stopIt] of Object.entries(STOPS)) {
  for (const outcome of ['succeeds', 'fails']) {
    test(`Alt+Delete does nothing once ${stop} while its delete is out, which then ${outcome}`, async (t) => {
      const { page, host } = await start(t, { path: `/conversations/${A}`, body: BODY, settings: ON });
      const held = holdRequests(host, isDelete);
      const errors = t.mock.method(console, 'error', () => {});
      noConfirm(page);
      press(page, 'Delete', { altKey: true });
      yes(page).click();
      assert.equal(held.length, 1);
      await stopIt(page);
      if (outcome === 'succeeds') held[0].resolve({});
      else held[0].reject(new Error('Not Found'));
      await flush();

      assert.equal(dialog(page), null);
      assert.deepEqual(host.navigations, []);
      assert.equal(errors.mock.callCount(), 0);
    });
  }

  test(`Alt+Shift+↓ does nothing once ${stop} while its search is out`, async (t) => {
    const { page, host } = await start(t, { path: `/conversations/${A}`, body: BODY, settings: ON });
    const held = holdRequests(host, isSearch);
    press(page, 'ArrowDown', { altKey: true, shiftKey: true });
    assert.equal(held.length, 1);
    await stopIt(page);
    held[0].resolve({ items: [{ id: B }] });
    await flush();

    assert.deepEqual(host.navigations, []);
  });
}

// Canvas's title at the top of the chat, which a double-click turns into a
// field to rename it in.
function addTitle(page) {
  const title = page.document.createElement('div');
  title.dataset.testid = 'conversation-name-title';
  title.textContent = 'Old name';
  title.addEventListener('dblclick', () => {
    const input = page.document.createElement('input');
    input.dataset.testid = 'conversation-name-input';
    input.value = title.textContent;
    title.replaceWith(input);
  });
  page.document.body.prepend(title);
}
const titleInput = (page) => page.document.querySelector('[data-testid="conversation-name-input"]');

test('F2 renames the open conversation, with its title selected', async (t) => {
  const { page, host } = await start(t, {
    path: `/conversations/${A}`,
    body: BODY,
    settings: ON,
  });
  addTitle(page);
  assert.ok(press(page, 'F2').defaultPrevented);
  await flush();

  const input = titleInput(page);
  assert.equal(page.document.activeElement, input);
  assert.equal(input.selectionStart, 0);
  assert.equal(input.selectionEnd, 'Old name'.length);
  assert.deepEqual(host.requests, []);
});

test('F2 works from the message box too', async (t) => {
  const { page } = await start(t, {
    path: `/conversations/${A}`,
    body: BODY,
    settings: ON,
  });
  addTitle(page);
  const composer = page.document.querySelector('[data-testid="chat-input"]');
  assert.ok(press(page, 'F2', {}, composer).defaultPrevented);
  await flush();
  assert.equal(page.document.activeElement, titleInput(page));
});

test('F2 does nothing without a title, in other fields or while off', async (t) => {
  const { page } = await start(t, {
    path: `/conversations/${A}`,
    body: BODY,
    settings: ON,
  });
  assert.equal(press(page, 'F2').defaultPrevented, false);

  addTitle(page);
  const textarea = page.document.querySelector('textarea');
  assert.equal(press(page, 'F2', {}, textarea).defaultPrevented, false);

  await page.changeSettings({});
  assert.equal(press(page, 'F2').defaultPrevented, false);
  await flush();
  assert.equal(titleInput(page), null);
});
