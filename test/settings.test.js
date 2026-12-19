import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flush, mountPage, openSettings, SETTINGS_PATH, start } from './helpers.js';

const CARDS = `
  <article data-testid="canvas-extension-card-demo-page"><header></header><footer></footer></article>
  <article id="card" data-testid="canvas-extension-card-openhands-app-extras">
    <header></header><p>Description</p><footer></footer>
  </article>`;
// Customize's menu, as Canvas renders it.
const MENU =
  '<div id="menu"><a data-testid="sidebar-extensions-/plugins" href="/plugins">Plugins</a><a data-testid="sidebar-extensions-/apps" href="/apps">Apps</a></div>';

const switchFor = (page, key) =>
  page.document.querySelector(`[data-testid="extras-${key}-switch"]`);
const hintFor = (page, key) =>
  page.document.getElementById(
    switchFor(page, key).getAttribute('aria-describedby'),
  ).textContent;
const stored = (page) =>
  JSON.parse(page.window.localStorage.getItem('openhands-extras:settings'));

// Collects unhandled rejections until the test `t` ends.
function watchUnhandled(t) {
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  t.after(() => process.off('unhandledRejection', onUnhandled));
  return unhandled;
}

const SWITCH_KEYS = [
  'wideChat',
  'focusedNewChat',
  'responsiveTables',
  'collapseActivity',
  'keyboardShortcuts',
  'hideCommandSearch',
  'hideUpdateNotice',
  'swipeSidebar',
  'tabStatus',
  'notifications',
  'notificationSounds',
  'unreadMarkers',
  'reduceMotion',
  'clearFocus',
  'biggerTapTargets',
  'installableApp',
  'mobileFixes',
];

test('leaves its card on Customize > Apps as Canvas renders it', async (t) => {
  const { page } = await start(t, { body: CARDS });
  page.mutate();
  await flush();

  assert.equal(page.document.getElementById('card').children.length, 3);
});

test("adds Extras under Apps in Customize's menu", async (t) => {
  const { page, host, dispose } = await start(t, { body: MENU });

  const links = [...page.document.querySelectorAll('#menu > a')];
  assert.deepEqual(links.map((link) => link.textContent), ['Plugins', 'Apps', 'Extras']);
  links[2].click();
  assert.deepEqual(host.navigations, [SETTINGS_PATH]);

  // The compact menu renders its links when opened.
  page.document.body.insertAdjacentHTML('beforeend', MENU.replace('id="menu"', 'id="compact"'));
  await flush();
  assert.equal(page.document.querySelector('#compact > a:last-child').textContent, 'Extras');

  dispose();
  assert.equal(page.document.querySelector('[data-testid="sidebar-extensions-extras"]'), null);
});

test("hides the settings page's sidebar link", async (t) => {
  const { page } = await start(t);
  const style = page.document.getElementById('openhands-extras-sidebar').textContent;
  assert.match(style, /sidebar-canvas-extension-openhands-app-extras-settings/);
});

test('lists every switch under its group on the settings page, beside Customize', async (t) => {
  const { page, host } = await openSettings(t);

  const headings = [...page.document.querySelectorAll('h3')].map((h) => h.textContent);
  assert.deepEqual(headings, ['Chat', 'Sidebar', 'Notifications', 'Accessibility', 'Phone and app']);
  for (const key of SWITCH_KEYS) {
    assert.equal(switchFor(page, key).checked, false, key);
    assert.ok(hintFor(page, key), `${key} has a description`);
  }
  const current = page.document.querySelector('aside [aria-current="page"]');
  assert.equal(current.textContent, 'Extras');
  page.document.querySelector('aside a').click();
  assert.deepEqual(host.navigations, ['/mcp']);
});

test('redraws the switches when another tab changes the settings', async (t) => {
  const { page } = await openSettings(t);

  await page.changeSettings({ wideChat: true });
  assert.equal(switchFor(page, 'wideChat').checked, true);
});

test('resets the switches when another tab clears storage, without saving the old ones back', async (t) => {
  const { page } = await openSettings(t, { settings: { wideChat: true, tabStatus: true } });
  assert.equal(switchFor(page, 'wideChat').checked, true);

  await page.clearStorage();
  for (const key of SWITCH_KEYS) assert.equal(switchFor(page, key).checked, false, key);
  assert.equal(page.document.getElementById('openhands-extras-wide-chat'), null);

  switchFor(page, 'reduceMotion').click();
  await flush();
  assert.equal(stored(page).reduceMotion, true);
  assert.equal(stored(page).wideChat, false);
});

test('keeps focus on a switch when another tab changes the settings', async (t) => {
  const { page } = await openSettings(t);
  switchFor(page, 'tabStatus').focus();

  await page.changeSettings({ wideChat: true });
  assert.equal(page.document.activeElement, switchFor(page, 'tabStatus'));
});

test('keeps focus on Reset settings once it resets', async (t) => {
  const { page } = await openSettings(t, { settings: { wideChat: true } });
  const button = () => page.document.querySelector('[data-testid="extras-reset-settings"]');

  button().focus();
  button().click();
  await flush();
  assert.equal(page.document.activeElement, button());
});

test('saves and applies a switch', async (t) => {
  const { page } = await openSettings(t);

  switchFor(page, 'wideChat').click();
  await flush();

  assert.equal(stored(page).wideChat, true);
  assert.ok(page.document.getElementById('openhands-extras-wide-chat'));
});

test('turns notifications back off when the browser denies permission', async (t) => {
  const { page } = await openSettings(t, {
    before(page) {
      page.permission = 'default';
      page.permissionAnswer = 'denied';
    },
  });

  switchFor(page, 'notifications').click();
  await flush();

  assert.equal(switchFor(page, 'notifications').checked, false);
  assert.match(hintFor(page, 'notifications'), /blocked/);
  assert.equal(stored(page).notifications, false);
});

test('turns notifications back off when the permission prompt fails', async (t) => {
  const unhandled = watchUnhandled(t);
  const { page } = await openSettings(t, {
    before(page) {
      page.permission = 'default';
      page.window.Notification.requestPermission = () => Promise.reject(new Error('No prompt'));
    },
  });

  switchFor(page, 'notifications').click();
  await flush();

  assert.equal(switchFor(page, 'notifications').checked, false);
  assert.match(hintFor(page, 'notifications'), /hasn't allowed/);
  assert.equal(stored(page).notifications, false);
  assert.deepEqual(unhandled, []);
});

test('shows notifications Off while blocked, keeping the setting On', async (t) => {
  const { page } = await openSettings(t, {
    settings: { notifications: true },
    before: (page) => (page.permission = 'denied'),
  });

  assert.equal(switchFor(page, 'notifications').checked, false);
  assert.match(hintFor(page, 'notifications'), /blocked/);
  assert.equal(stored(page).notifications, true);

  // Allowed again in the browser, the switch follows on the next redraw.
  page.permission = 'granted';
  await page.changeSettings({ notifications: true, wideChat: true });
  assert.equal(switchFor(page, 'notifications').checked, true);
});

test('shows notifications On when they are on and allowed', async (t) => {
  const { page } = await openSettings(t, {
    settings: { notifications: true },
    before: (page) => (page.permission = 'granted'),
  });

  assert.equal(switchFor(page, 'notifications').checked, true);
  assert.doesNotMatch(hintFor(page, 'notifications'), /blocked/);
});

test('keeps notifications Off when turned on while blocked', async (t) => {
  const { page } = await openSettings(t, {
    settings: { notifications: true },
    before(page) {
      page.permission = 'denied';
      page.permissionAnswer = 'denied';
    },
  });

  switchFor(page, 'notifications').click();
  await flush();
  assert.equal(switchFor(page, 'notifications').checked, false);
  assert.match(hintFor(page, 'notifications'), /blocked/);
});

test('presents each setting as a switch, with a hint read out as it changes', async (t) => {
  const { page } = await openSettings(t);

  for (const key of ['wideChat', 'notifications']) {
    const input = switchFor(page, key);
    assert.equal(input.getAttribute('role'), 'switch', key);
    assert.equal(input.closest('label').querySelector('div'), null, 'only phrasing content in a label');
    const hint = page.document.getElementById(input.getAttribute('aria-describedby'));
    assert.equal(hint.getAttribute('aria-live'), 'polite', key);
  }
});

test("lays out each switch as Canvas's settings do: switch and text in the label, the description linked below", async (t) => {
  const { page } = await openSettings(t);

  for (const key of SWITCH_KEYS) {
    const input = switchFor(page, key);
    const label = input.closest('label');
    const row = label.parentElement;
    assert.ok(label.querySelector('span[aria-hidden="true"]'), `${key}'s label holds the switch`);
    assert.equal(input.labels[0], label, key);
    assert.ok(label.textContent.trim(), `${key}'s label has its text`);
    assert.ok(label.classList.contains('w-fit'), key);
    assert.ok(label.classList.contains('has-focus-visible:outline-2'), `${key}'s label shows the focus ring`);

    // The description is outside the label, under it, lined up with its text.
    const hint = page.document.getElementById(input.getAttribute('aria-describedby'));
    assert.ok(hint, `${key} is described`);
    assert.equal(label.contains(hint), false, key);
    assert.equal(hint.tagName, 'P', key);
    assert.equal(hint.parentElement.className, 'pl-12', key);
    assert.equal(hint.parentElement.parentElement, row, key);
    assert.ok(row.classList.contains('gap-1.5'), key);
    assert.ok(row.closest('.grid').classList.contains('xl:grid-cols-2'), key);
  }

  assert.equal(switchFor(page, 'wideChat').closest('label').textContent.trim(), 'Wide chat');

  const select = page.document.querySelector('[data-testid="extras-fontSize-select"]');
  const hint = page.document.getElementById(select.getAttribute('aria-describedby'));
  assert.equal(hint.textContent, 'Make text and spacing smaller or larger.');
  assert.equal(select.labels[0].textContent, 'Font size');
});

test('ignores a switch that finishes changing after the app is disabled', async (t) => {
  let answer;
  const { page, dispose } = await openSettings(t, {
    settings: { wideChat: true },
    before(page) {
      page.permission = 'default';
      page.window.Notification.requestPermission = () =>
        new Promise((resolve) => {
          answer = () => {
            page.permission = 'granted';
            resolve('granted');
          };
        });
    },
  });
  switchFor(page, 'notifications').click();
  await flush();

  // Disabled while the permission prompt is still open.
  dispose();
  answer();
  await flush();
  assert.equal(page.document.getElementById('openhands-extras-wide-chat'), null);
  assert.deepEqual(stored(page), { wideChat: true });
});

test('resets the settings, turning every feature off', async (t) => {
  const { page } = await openSettings(t, { settings: { wideChat: true, tabStatus: true } });
  assert.ok(page.document.getElementById('openhands-extras-wide-chat'));

  page.document.querySelector('[data-testid="extras-reset-settings"]').click();
  await flush();

  assert.equal(page.window.localStorage.getItem('openhands-extras:settings'), null);
  assert.equal(page.document.getElementById('openhands-extras-wide-chat'), null);
  assert.equal(switchFor(page, 'wideChat').checked, false);
  assert.equal(switchFor(page, 'tabStatus').checked, false);
});

test('a reset while the permission prompt is open keeps every switch off', async (t) => {
  let answer;
  const { page } = await openSettings(t, {
    before(page) {
      page.window.Notification.requestPermission = () =>
        new Promise((resolve) => {
          answer = () => {
            page.permission = 'granted';
            resolve('granted');
          };
        });
    },
  });
  switchFor(page, 'notifications').click();
  await flush();

  page.document.querySelector('[data-testid="extras-reset-settings"]').click();
  answer();
  await flush();
  assert.equal(page.window.localStorage.getItem('openhands-extras:settings'), null);
  assert.equal(switchFor(page, 'notifications').checked, false);
});

test('keeps redrawing after Canvas cleans up an earlier mount late', async (t) => {
  const { page, host } = await start(t, { path: SETTINGS_PATH });
  const { unmount: first } = await mountPage(page, host, 'settings');
  await mountPage(page, host, 'settings');
  first();

  await page.changeSettings({ wideChat: true });
  assert.equal(switchFor(page, 'wideChat').checked, true);
});

test('shows the keyboard shortcuts, and links back to Customize on small screens', async (t) => {
  const { page, host } = await openSettings(t);

  page.document.querySelector('[data-testid="extras-show-shortcuts"]').click();
  assert.ok(page.document.getElementById('openhands-extras-shortcuts'));

  const back = [...page.document.querySelectorAll('a')].find((a) => a.textContent === '← Customize');
  assert.ok(back.classList.contains('lg:hidden'));
  back.click();
  assert.deepEqual(host.navigations, ['/apps']);
});

test("keeps each switch's hidden checkbox inside its label, so focusing it doesn't scroll the page", async (t) => {
  const { page } = await openSettings(t);

  for (const key of SWITCH_KEYS) {
    assert.ok(switchFor(page, key).closest('label').classList.contains('relative'), key);
  }
});

test('Reset settings puts every setting back, with no Undo', async (t) => {
  const { page } = await openSettings(t, { settings: { wideChat: true, fontSize: 'large' } });
  page.document.querySelector('[data-testid="extras-reset-settings"]').click();
  await flush();

  assert.equal(stored(page), null);
  assert.equal(switchFor(page, 'wideChat').checked, false);
  assert.equal(page.document.querySelector('[data-testid="extras-undo-reset"]'), null);
});

test('shows Show keyboard shortcuts only while they are on', async (t) => {
  const { page } = await openSettings(t);
  const button = () => page.document.querySelector('[data-testid="extras-show-shortcuts"]');
  assert.equal(button().hidden, true);

  switchFor(page, 'keyboardShortcuts').click();
  await flush();
  assert.equal(button().hidden, false);
});

test('shows Check for changes every only while a setting that checks is on', async (t) => {
  const { page } = await openSettings(t);
  // The row in its section's grid.
  const choice = () =>
    page.document.querySelector('[data-testid="extras-checkInterval-select"]').closest('.grid > div');
  assert.equal(choice().hidden, true);

  for (const key of ['collapseActivity', 'tabStatus', 'notificationSounds', 'unreadMarkers']) {
    switchFor(page, key).click();
    await flush();
    assert.equal(choice().hidden, false, key);
    switchFor(page, key).click();
    await flush();
    assert.equal(choice().hidden, true, key);
  }
});

test('offers how often to check for changes, every 10 seconds by default', async (t) => {
  const { page } = await openSettings(t);

  const select = page.document.querySelector('[data-testid="extras-checkInterval-select"]');
  assert.equal(select.value, '10s');
  assert.deepEqual(
    [...select.options].map((option) => option.textContent),
    [
      'Disabled',
      '5 seconds',
      '10 seconds',
      '20 seconds',
      '30 seconds',
      '1 minute',
      '2 minutes',
      '3 minutes',
      '5 minutes',
      '10 minutes',
      '30 minutes',
      '1 hour',
      '6 hours',
    ],
  );
  assert.equal(select.closest('section').querySelector('h3').textContent, 'Notifications');
});

test('shows Send a test notification and Play chime only while their switch is on', async (t) => {
  const { page } = await openSettings(t);
  const button = (id) => page.document.querySelector(`[data-testid="extras-${id}"]`);

  for (const [key, id] of [['notifications', 'test-notification'], ['notificationSounds', 'play-chime']]) {
    assert.equal(button(id).hidden, true, id);
    switchFor(page, key).click();
    await flush();
    assert.equal(button(id).hidden, false, id);
    assert.ok(button(id).closest('.pl-12').contains(page.document.getElementById(`extras-${key}-hint`)), id);
  }
});

test('sends a test notification even while you are watching', async (t) => {
  const { page } = await openSettings(t, { settings: { notifications: true } });
  const button = () => page.document.querySelector('[data-testid="extras-test-notification"]');
  button().focus();

  button().click();
  await flush();
  assert.deepEqual(page.notifications.map((notification) => notification.title), ['Extras']);
  assert.equal(page.document.activeElement, button());
});

test('asks for permission before a test notification, and shows when blocked', async (t) => {
  const { page } = await openSettings(t, {
    settings: { notifications: true },
    before(page) {
      page.permission = 'default';
      page.permissionAnswer = 'denied';
    },
  });

  page.document.querySelector('[data-testid="extras-test-notification"]').click();
  await flush();
  assert.equal(page.notifications.length, 0);
  assert.match(hintFor(page, 'notifications'), /blocked/);
});

test('says when the browser refuses a test notification', async (t) => {
  const unhandled = watchUnhandled(t);
  // As on Android, where only service workers may show notifications.
  class Refusing {
    static permission = 'granted';
    constructor() {
      throw new TypeError('Illegal constructor');
    }
  }
  const { page } = await openSettings(t, {
    settings: { notifications: true },
    before(page) {
      page.window.Notification = Refusing;
      globalThis.Notification = Refusing;
    },
  });

  page.document.querySelector('[data-testid="extras-test-notification"]').click();
  await flush();
  assert.match(hintFor(page, 'notifications'), /couldn't show/);
  assert.equal(switchFor(page, 'notifications').checked, true);
  assert.deepEqual(unhandled, []);
});

test('plays the chime from Play chime', async (t) => {
  const { page } = await openSettings(t, { settings: { notificationSounds: true } });

  page.document.querySelector('[data-testid="extras-play-chime"]').click();
  await flush();
  assert.deepEqual(page.tones, [880, 660]);
});

test('plays the chime from Play chime once the browser lets sound resume', async (t) => {
  const { page } = await openSettings(t, {
    settings: { notificationSounds: true },
    // Suspended, as before any click, until the click resumes it.
    before(page) {
      const { prototype } = page.window.AudioContext;
      Object.defineProperty(prototype, 'state', { get() { return this.running ? 'running' : 'suspended'; } });
      prototype.resume = async function () { this.running = true; };
    },
  });

  page.document.querySelector('[data-testid="extras-play-chime"]').click();
  await flush();
  assert.deepEqual(page.tones, [880, 660]);
});

test('Play chime and its switch cope with the browser refusing sound', async (t) => {
  const unhandled = watchUnhandled(t);
  const { page } = await openSettings(t, {
    before(page) {
      const { prototype } = page.window.AudioContext;
      Object.defineProperty(prototype, 'state', { get: () => 'suspended' });
      prototype.resume = () => Promise.reject(new Error('Not allowed'));
    },
  });

  switchFor(page, 'notificationSounds').click();
  await flush();
  assert.equal(switchFor(page, 'notificationSounds').checked, true);
  page.document.querySelector('[data-testid="extras-play-chime"]').click();
  await flush();
  page.document.body.dispatchEvent(new page.window.Event('pointerdown', { bubbles: true }));
  await flush();
  assert.deepEqual(page.tones, []);
  assert.deepEqual(unhandled, []);
});

// Canvas's sidebar links to app pages, as it renders them.
const appLink = (name, label) =>
  `<a data-testid="sidebar-canvas-extension-${name}-settings" href="/extensions/${name}/settings"><span><svg width="18" height="18" viewBox="0 0 24 24"><rect width="18" height="18" x="3" y="3" rx="2"></rect></svg></span><span>${label}</span></a>`;
const menuLinks = (page) => [...page.document.querySelectorAll('aside a')];

test("lists other apps' settings pages after Extras in Customize's menu", async (t) => {
  const { page, host } = await openSettings(t, {
    body: appLink('openhands-app-voice', 'Voice') + appLink('openhands-app-extras', 'Extras'),
  });

  const links = menuLinks(page);
  assert.deepEqual(links.map((link) => link.textContent), ['MCP Servers', 'Skills', 'Plugins', 'Apps', 'Extras', 'Voice']);
  const voice = links.at(-1);
  assert.equal(new URL(voice.href).pathname, '/extensions/openhands-app-voice/settings');
  assert.equal(voice.getAttribute('aria-current'), null);
  assert.equal(voice.querySelector('svg').getAttribute('width'), '16');
  voice.click();
  assert.deepEqual(host.navigations, ['/extensions/openhands-app-voice/settings']);

  // Rendered again, Canvas's sidebar adds no second Voice.
  page.document.body.insertAdjacentHTML('beforeend', appLink('openhands-app-voice', 'Voice'));
  await flush();
  assert.equal(menuLinks(page).length, 6);
});

test("copies another app's icon as it is, rather than parsing it again", async (t) => {
  const { page } = await openSettings(t, {
    body: appLink('openhands-app-voice', 'Voice') + appLink('openhands-app-extras', 'Extras'),
    // Parsed again, an HTML element in an SVG would land outside it.
    before(page) {
      page.document.querySelector('svg').append(page.document.createElement('b'));
    },
  });

  const icon = menuLinks(page).at(-1).querySelector('svg');
  assert.equal(icon.getAttribute('width'), '16');
  assert.ok(icon.querySelector('b'));
});

test("lists nothing more in Customize's menu without other apps, until Canvas links one", async (t) => {
  const { page } = await openSettings(t, { body: appLink('openhands-app-extras', 'Extras') });
  const labels = () => menuLinks(page).map((link) => link.textContent).slice(4);
  assert.deepEqual(labels(), ['Extras']);

  page.document.body.insertAdjacentHTML('beforeend', appLink('openhands-app-voice', 'Voice'));
  await flush();
  assert.deepEqual(labels(), ['Extras', 'Voice']);
});
