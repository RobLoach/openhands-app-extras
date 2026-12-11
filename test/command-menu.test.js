import { test } from 'node:test';
import assert from 'node:assert/strict';
import { A, B, flush, start } from './helpers.js';

// The sidebar's conversations, as Canvas renders them.
const card = (id, title, time = '5m') => `
  <a href="/conversations/${id}?backend=local">
    <div data-testid="conversation-card">
      <p data-testid="conversation-card-title"><span>${title}</span></p>
      <p><time>${time}</time></p>
    </div>
  </a>`;
const SIDEBAR = `${card(A, 'Fix the login page')}${card(B, 'Plan the release')}`;
// Canvas's command menu, with what it found for the query.
const ACTIVE = 'command-menu-active-option';
const canvasOption = (id, active) =>
  `<a id="command-menu-option-${id}" href="/${id}" role="option" aria-selected="${active}" class="${active ? ACTIVE : 'text-muted'}"><span aria-hidden="true" class="${active ? 'border-accent' : 'border-border'}"></span>${id}</a>`;
const menu = (query, ids = ['settings', 'runtime']) => `
  <div data-testid="command-menu" role="dialog" aria-modal="true">
    <button class="command-menu-backdrop" aria-label="Close command menu"></button>
    <input id="command-menu-search" role="combobox" value="${query}"
      ${ids.length ? `aria-activedescendant="command-menu-option-${ids[0]}"` : ''}>
    <div id="command-menu-results" role="listbox">
      ${ids.length
        ? `<section><div>Settings</div><div>${ids.map((id, i) => canvasOption(id, i === 0)).join('')}</div></section>`
        : '<div id="empty"><p>No commands found</p></div>'}
    </div>
  </div>`;
const ON = { commandMenuConversations: true };

const listed = (page) =>
  [...page.document.querySelectorAll('#openhands-extras-command-conversations [role="option"]')].map(
    (option) => option.querySelector('.text-sm').textContent,
  );
const field = (page) => page.document.getElementById('command-menu-search');
function press(page, key) {
  const event = new page.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  field(page).dispatchEvent(event);
  return event;
}
// Typing into the search, as Canvas then renders its results again.
async function type(page, query, ids) {
  page.document.querySelector('[data-testid="command-menu"]').outerHTML = menu(query, ids);
  field(page).dispatchEvent(new page.window.Event('input', { bubbles: true }));
  await flush();
}

test('Conversations in command menu is off by default', async (t) => {
  const { page } = await start(t, { body: SIDEBAR + menu('login') });

  assert.deepEqual(listed(page), []);
});

test("lists the sidebar's conversations whose titles match, after Canvas's own results", async (t) => {
  const { page } = await start(t, { body: SIDEBAR + menu('the LOGIN'), settings: ON });

  assert.deepEqual(listed(page), ['Fix the login page']);
  const results = page.document.getElementById('command-menu-results');
  assert.equal(results.lastElementChild.id, 'openhands-extras-command-conversations');
  assert.match(results.lastElementChild.textContent, /Conversations/);
  assert.match(results.lastElementChild.textContent, /5m/);
});

test('lists nothing before you type, and follows what you type', async (t) => {
  const { page } = await start(t, { body: SIDEBAR + menu(''), settings: ON });
  assert.deepEqual(listed(page), []);

  await type(page, 'the');
  assert.deepEqual(listed(page), ['Fix the login page', 'Plan the release']);
  await type(page, 'release');
  assert.deepEqual(listed(page), ['Plan the release']);
});

test('takes the place of "No commands found" while there are some', async (t) => {
  const { page } = await start(t, { body: SIDEBAR + menu('release', []), settings: ON });
  assert.equal(page.document.getElementById('empty').hidden, true);

  await type(page, 'nothing like it', []);
  assert.deepEqual(listed(page), []);
  assert.equal(page.document.getElementById('empty').hidden, false);
});

test("↓ from Canvas's last option moves on to the conversations, and ↑ goes back", async (t) => {
  const { page } = await start(t, { body: SIDEBAR + menu('the'), settings: ON });
  const [first, second] = page.document.querySelectorAll('#openhands-extras-command-conversations [role="option"]');
  const canvasFirst = page.document.getElementById('command-menu-option-settings');

  // Canvas moves through its own.
  assert.equal(press(page, 'ArrowDown').defaultPrevented, false);
  field(page).setAttribute('aria-activedescendant', 'command-menu-option-runtime');
  const canvasLast = page.document.getElementById('command-menu-option-runtime');
  canvasLast.className = ACTIVE;
  canvasFirst.className = 'text-muted';

  assert.ok(press(page, 'ArrowDown').defaultPrevented);
  assert.equal(field(page).getAttribute('aria-activedescendant'), first.id);
  assert.equal(first.getAttribute('aria-selected'), 'true');
  assert.match(first.className, new RegExp(ACTIVE));
  assert.doesNotMatch(canvasLast.className, new RegExp(ACTIVE));

  press(page, 'ArrowDown');
  assert.equal(second.getAttribute('aria-selected'), 'true');
  assert.equal(first.getAttribute('aria-selected'), 'false');
  // It stops at the last.
  press(page, 'ArrowDown');
  assert.equal(second.getAttribute('aria-selected'), 'true');

  press(page, 'ArrowUp');
  assert.ok(press(page, 'ArrowUp').defaultPrevented);
  assert.equal(field(page).getAttribute('aria-activedescendant'), 'command-menu-option-runtime');
  assert.match(canvasLast.className, new RegExp(ACTIVE));
  assert.equal(first.getAttribute('aria-selected'), 'false');
});

test("hovering one of Canvas's own options gives it back the highlight", async (t) => {
  const { page } = await start(t, { body: SIDEBAR + menu('the'), settings: ON });
  const canvasLast = page.document.getElementById('command-menu-option-runtime');
  field(page).setAttribute('aria-activedescendant', canvasLast.id);
  canvasLast.className = ACTIVE;
  press(page, 'ArrowDown');
  assert.doesNotMatch(canvasLast.className, new RegExp(ACTIVE));

  canvasLast.dispatchEvent(new page.window.MouseEvent('mousemove', { bubbles: true }));
  assert.equal(field(page).getAttribute('aria-activedescendant'), canvasLast.id);
  assert.match(canvasLast.className, new RegExp(ACTIVE));
  const [first] = page.document.querySelectorAll('#openhands-extras-command-conversations [role="option"]');
  assert.equal(first.getAttribute('aria-selected'), 'false');
});

test("leaves Canvas's option as Canvas last drew it, when it changed it meanwhile", async (t) => {
  const { page } = await start(t, { body: SIDEBAR + menu('the'), settings: ON });
  const canvasLast = page.document.getElementById('command-menu-option-runtime');
  field(page).setAttribute('aria-activedescendant', canvasLast.id);
  canvasLast.className = ACTIVE;
  press(page, 'ArrowDown');
  // Canvas redraws it, e.g. as no longer its active one.
  canvasLast.className = 'text-muted';

  press(page, 'ArrowUp');
  assert.equal(canvasLast.className, 'text-muted');
});

test('↓ goes straight to the conversations when Canvas found nothing', async (t) => {
  const { page } = await start(t, { body: SIDEBAR + menu('release', []), settings: ON });
  assert.ok(press(page, 'ArrowDown').defaultPrevented);

  assert.equal(
    field(page).getAttribute('aria-activedescendant'),
    `command-menu-option-extras-conversation-${B}`,
  );
});

test('Enter opens the active conversation, by its sidebar link, and closes the menu', async (t) => {
  const { page, host } = await start(t, { body: SIDEBAR + menu('release', []), settings: ON });
  let closed = 0;
  page.document.querySelector('.command-menu-backdrop').addEventListener('click', () => (closed += 1));
  press(page, 'ArrowDown');
  assert.ok(press(page, 'Enter').defaultPrevented);

  assert.deepEqual(host.navigations, [`/conversations/${B}?backend=local`]);
  assert.equal(closed, 1);
});

test("Enter is left to Canvas while its own option is active", async (t) => {
  const { page, host } = await start(t, { body: SIDEBAR + menu('release'), settings: ON });

  assert.equal(press(page, 'Enter').defaultPrevented, false);
  assert.deepEqual(host.navigations, []);
});

test('a click opens a conversation too', async (t) => {
  const { page, host } = await start(t, { body: SIDEBAR + menu('login'), settings: ON });
  page.document.querySelector('#openhands-extras-command-conversations [role="option"]').click();

  assert.deepEqual(host.navigations, [`/conversations/${A}?backend=local`]);
});

test('goes when switched off, and lists again when switched on', async (t) => {
  const { page } = await start(t, { body: SIDEBAR + menu('release', []), settings: ON });
  await page.changeSettings({});
  assert.deepEqual(listed(page), []);
  assert.equal(page.document.getElementById('empty').hidden, false);

  await page.changeSettings(ON);
  assert.deepEqual(listed(page), ['Plan the release']);
});

test('goes when the app is disposed', async (t) => {
  const { page, dispose } = await start(t, { body: SIDEBAR + menu('release'), settings: ON });
  dispose();

  assert.deepEqual(listed(page), []);
});

test("doesn't look for the menu on page changes while off", async (t) => {
  const { page } = await start(t, { body: SIDEBAR + menu('login') });
  const looked = [];
  const query = page.document.querySelector.bind(page.document);
  page.document.querySelector = (selector) => {
    looked.push(selector);
    return query(selector);
  };
  page.mutate();
  await flush();

  assert.equal(looked.includes('[data-testid="command-menu"]'), false);
});
