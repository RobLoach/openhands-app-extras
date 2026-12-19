import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  A,
  B,
  activateExtension,
  fakeHost,
  flush,
  setupPage,
  start,
} from './helpers.js';

const UNSEEN = 'openhands-extras:unseen';
const unseen = (page) => page.window.localStorage.getItem(UNSEEN);

// Open conversation A with a run going, as seen by the extension.
const watchRun = (t, settings = { notifications: true }) =>
  start(t, {
    path: `/conversations/${A}`,
    head: '<title>Release</title>',
    settings,
    statuses: { [A]: 'running', [B]: 'idle' },
    titles: { [A]: 'Release', [B]: 'Other' },
    finalResponse: 'All tests pass.',
  });

async function finish(page, host, id = A, status = 'finished') {
  host.statuses[id] = status;
  await page.check();
}

// The app on Customize > Apps with unseen runs stored, and a host that
// answers status requests with respond(path).
async function withUnseen(t, ids, respond) {
  const page = setupPage(t, { settings: { tabStatus: true } });
  page.window.localStorage.setItem(UNSEEN, JSON.stringify(ids));
  const host = fakeHost();
  host.agentServer.request = async ({ path }) =>
    path.startsWith('/api/conversations?') ? respond() : 0;
  await activateExtension(page, host);
  return page;
}

test('notifies with the final reply when a run finishes in a background tab', async (t) => {
  const { page, host } = await watchRun(t);
  page.hidden = true;
  await finish(page, host);

  assert.equal(page.notifications.length, 1);
  const [notification] = page.notifications;
  assert.equal(notification.title, 'Release');
  assert.equal(notification.options.body, 'All tests pass.');
  assert.equal(notification.options.tag, `openhands-extras-${A}`);
});

test('notifies when the window is visible but not focused', async (t) => {
  const { page, host } = await watchRun(t);
  page.focused = false;
  await finish(page, host, A, 'waiting_for_confirmation');

  assert.deepEqual(
    page.notifications.map((notification) => notification.options.body),
    ['Do you want to continue with this action?'],
  );
});

test('stays quiet while you are watching the conversation', async (t) => {
  const { page, host } = await watchRun(t);
  await finish(page, host);

  assert.equal(page.notifications.length, 0);
});

test('stays quiet when notifications are off', async (t) => {
  const { page, host } = await watchRun(t, { tabStatus: true });
  page.hidden = true;
  await finish(page, host);

  assert.equal(page.notifications.length, 0);
});

test('follows a run after you open another conversation, then opens it on click', async (t) => {
  const { page, host } = await watchRun(t);
  page.navigate(`/conversations/${B}`);
  await page.check();
  assert.equal(host.requests.at(-1), `/api/conversations?ids=${A}&ids=${B}`);

  await finish(page, host, A, 'error');
  assert.equal(page.notifications.length, 1);
  assert.equal(page.notifications[0].options.body, 'Stopped with an error');

  page.notifications[0].onclick();
  assert.deepEqual(host.navigations, [`/conversations/${A}`]);
  assert.ok(page.notifications[0].closed);

  host.requests.length = 0;
  await page.check();
  assert.deepEqual(host.requests, [`/api/conversations?ids=${B}`]);
});

test('does not navigate when the notification is for the open conversation', async (t) => {
  const { page, host } = await watchRun(t);
  page.hidden = true;
  await finish(page, host);

  page.notifications[0].onclick();
  assert.deepEqual(host.navigations, []);
});

test('strips Markdown from the final reply and cuts it on a word', async (t) => {
  const { page, host } = await watchRun(t);
  page.hidden = true;
  const words = Array(60).fill('word').join(' ');
  host.agentServer.request = async ({ path }) =>
    path.endsWith('/agent_final_response')
      ? { response: `## Done\n\n- Fixed **the** \`bug\` in [extension.js](https://x.test)\n\n\`\`\`js\ncode();\n\`\`\`\n${words}` }
      : [{ execution_status: 'finished', title: 'Release' }];
  await page.check();

  const body = page.notifications[0].options.body;
  assert.ok(body.startsWith('Done Fixed the bug in extension.js word word'), body);
  assert.ok(body.endsWith('word…'), body);
  assert.ok(Array.from(body).length <= 201, body);
});

test("doesn't queue a chime while the browser still holds sound back", async (t) => {
  const { page, host } = await watchRun(t, { notificationSounds: true });
  // As before any click or key press since the page loaded.
  Object.defineProperty(page.window.AudioContext.prototype, 'state', { get: () => 'suspended' });
  page.hidden = true;
  await finish(page, host, A, 'waiting_for_confirmation');

  assert.deepEqual(page.tones, []);
});

test('chimes when a run needs confirmation while you are away', async (t) => {
  const { page, host } = await watchRun(t, { notificationSounds: true });
  page.hidden = true;
  await finish(page, host, A, 'waiting_for_confirmation');

  assert.deepEqual(page.tones, [880, 660]);
  assert.equal(page.notifications.length, 0);
});

test('unlocks the chime on the first click or key press after a reload', async (t) => {
  let contexts = 0;
  const { page } = await start(t, {
    settings: { notificationSounds: true },
    before(page) {
      const { AudioContext } = page.window;
      page.window.AudioContext = class extends AudioContext {
        constructor() {
          super();
          contexts += 1;
        }
      };
    },
  });
  assert.equal(contexts, 0);

  page.document.body.dispatchEvent(new page.window.KeyboardEvent('keydown', { bubbles: true }));
  assert.equal(contexts, 1);
});

const VIEWING = 'openhands-extras:viewing';
const viewing = (page) => JSON.parse(page.window.localStorage.getItem(VIEWING));
// Another window shows the conversation, as of when.
const viewElsewhere = (page, id, at = Date.now()) =>
  page.window.localStorage.setItem(VIEWING, JSON.stringify({ id, at }));

test('leaves a run to the window you are watching it in', async (t) => {
  const { page, host } = await watchRun(t);
  assert.deepEqual(viewing(page), { id: A, at: Date.now() });

  page.hidden = true;
  page.window.document.dispatchEvent(new page.window.Event('visibilitychange'));
  assert.equal(viewing(page), null);

  viewElsewhere(page, A);
  await finish(page, host);
  assert.equal(page.notifications.length, 0);
});

test('keeps sharing the run you are watching while checks go on, without writing at every one', async (t) => {
  const { page } = await watchRun(t);
  const { setItem } = page.window.Storage.prototype;
  let writes = 0;
  page.window.Storage.prototype.setItem = function (key, value) {
    if (key === VIEWING) writes += 1;
    return setItem.call(this, key, value);
  };
  t.after(() => {
    page.window.Storage.prototype.setItem = setItem;
  });
  for (let check = 0; check < 6; check++) {
    await page.check();
    assert.equal(viewing(page).id, A);
    assert.ok(Date.now() - viewing(page).at < 30000, 'fresh to other windows');
  }
  assert.equal(writes, 3, 'every other check');
});

test('stops sharing the run you are watching when the page goes away', async (t) => {
  const { page } = await watchRun(t);
  page.window.dispatchEvent(new page.window.Event('pagehide'));
  assert.equal(viewing(page), null);
});

test('notifies about a run another window stopped sharing a while ago', async (t) => {
  const { page, host } = await watchRun(t);
  page.hidden = true;
  page.window.document.dispatchEvent(new page.window.Event('visibilitychange'));
  // That window crashed a minute ago, so never cleared it.
  viewElsewhere(page, A, Date.now() - 60000);
  await finish(page, host);
  assert.equal(page.notifications.length, 1);
});

test('does not chime while you are watching or when a run finishes', async (t) => {
  const { page, host } = await watchRun(t, { notificationSounds: true });
  await finish(page, host, A, 'waiting_for_confirmation');
  page.hidden = true;
  await finish(page, host, A, 'finished');

  assert.deepEqual(page.tones, []);
});

test('badges the app icon with the runs that need you until you open them', async (t) => {
  const { page, host } = await watchRun(t, { tabStatus: true });
  assert.equal(page.badge, 0);

  page.navigate(`/conversations/${B}`);
  await page.check();
  await finish(page, host, A, 'waiting_for_confirmation');
  assert.equal(page.badge, 1);

  await finish(page, host, A, 'finished');
  assert.equal(page.badge, 1);

  page.navigate(`/conversations/${A}`);
  await page.check();
  assert.equal(page.badge, 0);
});

test('badges a run that ends while you are away, and clears when you return', async (t) => {
  const { page, host } = await watchRun(t, { tabStatus: true });
  await finish(page, host, A, 'waiting_for_confirmation');
  assert.equal(page.badge, 1, 'waiting for confirmation counts anywhere');

  await finish(page, host, A, 'finished');
  assert.equal(page.badge, 0, 'not when it ends while you watch');

  await finish(page, host, A, 'running');
  page.hidden = true;
  await finish(page, host, A, 'finished');
  assert.equal(page.badge, 1);

  page.returnToTab();
  assert.equal(page.badge, 0);
});

test('clears the app icon badge when switched off', async (t) => {
  const { page, host } = await watchRun(t, { tabStatus: true });
  page.hidden = true;
  await finish(page, host);
  assert.equal(page.badge, 1);

  await page.changeSettings({});
  assert.equal(page.badge, 0);
});

test('counts conversations waiting for confirmation that this tab never saw', async (t) => {
  const { page, host } = await watchRun(t, { tabStatus: true });
  host.statuses[B] = 'waiting_for_confirmation';
  await page.wait(10_000);
  assert.equal(page.badge, 1);
});

test('remembers unseen runs across reloads and shares them between windows', async (t) => {
  const { page, host } = await watchRun(t, { tabStatus: true });
  page.hidden = true;
  await finish(page, host);
  assert.equal(unseen(page), JSON.stringify([A]));

  // A fresh load of the app, as after a reload, starts from the stored runs.
  page.dispose();
  page.badge = undefined;
  await activateExtension(page, host);
  assert.equal(page.badge, 1);

  // Another window opened the run.
  page.window.localStorage.removeItem(UNSEEN);
  page.window.dispatchEvent(new page.window.StorageEvent('storage', { key: UNSEEN }));
  assert.equal(page.badge, 0);
});

test('forgets unseen runs when another tab clears storage', async (t) => {
  const { page, host } = await watchRun(t, { tabStatus: true });
  page.hidden = true;
  await finish(page, host);
  assert.equal(page.badge, 1);

  await page.clearStorage();
  assert.equal(page.badge, 0);
  page.returnToTab();
  await page.check();
  assert.equal(unseen(page), null);
  assert.equal(page.window.localStorage.getItem('openhands-extras:viewing'), null);
});

test("counts a run once whether or not its link has Canvas's dashes", async (t) => {
  const dashed = `${A.slice(0, 8)}-${A.slice(8, 12)}-${A.slice(12, 16)}-${A.slice(16, 20)}-${A.slice(20)}`;
  const { page, host } = await start(t, {
    path: `/conversations/${dashed}`,
    settings: { tabStatus: true },
    statuses: { [A]: 'running' },
  });
  page.window.localStorage.setItem(UNSEEN, JSON.stringify([dashed]));
  page.hidden = true;
  await finish(page, host);
  assert.equal(page.badge, 1);

  page.navigate(`/conversations/${A}`);
  page.returnToTab();
  await page.check();
  assert.equal(page.badge, 0);
});

test('drops unseen runs that were resumed or deleted elsewhere', async (t) => {
  const page = await withUnseen(t, [A, B], () => [{ execution_status: 'running' }, null]);

  assert.equal(unseen(page), null);
  assert.equal(page.badge, 0);
});

test('parses the unseen runs only when they change, not per conversation', async (t) => {
  const ended = { execution_status: 'finished' };
  const page = await withUnseen(t, [A, B], () => [ended, ended]);
  const parse = t.mock.method(JSON, 'parse');
  await page.check();
  const stored = unseen(page);
  assert.equal(parse.mock.calls.filter((call) => call.arguments[0] === stored).length, 0);
  assert.equal(page.badge, 2);
});

test('keeps the unseen runs when the server answers unexpectedly', async (t) => {
  let answer = { detail: 'Bad gateway' };
  const page = await withUnseen(t, [A], () => {
    if (answer instanceof Error) throw answer;
    return answer;
  });
  assert.equal(unseen(page), JSON.stringify([A]));
  assert.equal(page.badge, 1);

  answer = new Error('Offline');
  await page.check();
  assert.equal(unseen(page), JSON.stringify([A]));
});

test('a notification the browser refuses is not an unhandled error', async (t) => {
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  t.after(() => process.off('unhandledRejection', onUnhandled));
  const { page, host } = await watchRun(t);
  // As on Android, where only service workers may show notifications.
  class Refusing {
    static permission = 'granted';
    constructor() {
      throw new TypeError('Illegal constructor');
    }
  }
  page.window.Notification = Refusing;
  globalThis.Notification = Refusing;
  page.hidden = true;
  await finish(page, host);
  await flush();
  assert.deepEqual(unhandled, []);
});

test('closes its audio when disabled', async (t) => {
  const { page, host } = await watchRun(t, { notificationSounds: true });
  page.hidden = true;
  await finish(page, host, A, 'waiting_for_confirmation');
  assert.deepEqual(page.tones, [880, 660]);

  page.dispose();
  assert.equal(page.audioClosed, true);
});

test("says the status in Canvas's language", async (t) => {
  const { page, host } = await watchRun(t);
  page.document.documentElement.lang = 'de';
  const fetched = [];
  globalThis.fetch = async (url) => {
    fetched.push(url);
    return {
      ok: true,
      json: async () => ({
        CHAT_INTERFACE$USER_ASK_CONFIRMATION: 'Möchten Sie mit dieser Aktion fortfahren?',
      }),
    };
  };
  page.hidden = true;
  await finish(page, host, A, 'waiting_for_confirmation');
  await finish(page, host, A, 'running');
  await finish(page, host, A, 'stuck');

  assert.deepEqual(
    page.notifications.map((notification) => notification.options.body),
    [
      'Möchten Sie mit dieser Aktion fortfahren?',
      // Untranslated, it stays English.
      'Got stuck',
    ],
  );
  assert.deepEqual(fetched, ['https://canvas.test/locales/de/openhands.json'], 'fetched once');
});

test("leaves the open conversation's chime to Canvas's own sound when that's on", async (t) => {
  const { page, host } = await watchRun(t, { notificationSounds: true });
  const request = host.agentServer.request;
  host.agentServer.request = async (call) =>
    call.path === '/api/settings'
      ? { misc_settings: { app_preferences: { enable_sound_notifications: true } } }
      : request(call);
  page.hidden = true;
  await finish(page, host, A, 'waiting_for_confirmation');
  assert.deepEqual(page.tones, []);

  // Canvas only sounds for the conversation on screen.
  await finish(page, host, A, 'running');
  page.hidden = false;
  page.navigate(`/conversations/${B}`);
  await page.check();
  await finish(page, host, A, 'waiting_for_confirmation');
  assert.deepEqual(page.tones, [880, 660]);
});

test("still chimes for the open conversation when Canvas's settings fail to load", async (t) => {
  const { page, host } = await watchRun(t, { notificationSounds: true });
  const request = host.agentServer.request;
  host.agentServer.request = async (call) => {
    if (call.path === '/api/settings') throw new Error('Offline');
    return request(call);
  };
  page.hidden = true;
  await finish(page, host, A, 'waiting_for_confirmation');
  assert.deepEqual(page.tones, [880, 660]);
});

test('keeps only the newest 50 runs that ended while you were away', async (t) => {
  const old = Array.from({ length: 60 }, (_, index) => index.toString(16).padStart(32, '0'));
  const { page, host } = await start(t, {
    path: `/conversations/${A}`,
    settings: { tabStatus: true },
    statuses: { [A]: 'running', ...Object.fromEntries(old.map((id) => [id, 'finished'])) },
    before: (page) => page.window.localStorage.setItem(UNSEEN, JSON.stringify(old)),
  });
  page.hidden = true;
  await finish(page, host);

  const kept = JSON.parse(unseen(page));
  assert.equal(kept.length, 50);
  assert.equal(kept.at(-1), A);
  assert.ok(!kept.includes(old[0]));
});

test('key presses only unlock the chime while it is still locked', async (t) => {
  let context = null;
  let resumes = 0;
  const { page } = await start(t, {
    settings: { notificationSounds: true },
    before(page) {
      page.window.AudioContext = class {
        state = 'suspended';
        constructor() {
          context = this;
        }
        resume() {
          resumes += 1;
        }
        close() {}
      };
    },
  });
  const press = () => page.window.dispatchEvent(new page.window.KeyboardEvent('keydown', { key: 'a' }));
  press();
  assert.equal(resumes, 1);

  context.state = 'running';
  press();
  press();
  assert.equal(resumes, 1);
});
