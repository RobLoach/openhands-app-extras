// Extras: Agent Canvas tweaks, each a setting in settings.js, turned on from
// this app's settings page under Customize and saved in the browser's
// localStorage. The README says what each does. Canvas loads an app from one
// file, so these modules are built into extension.js.
//
// Each feature is an object with any of refresh() (settings changed),
// onDomChange(records), onStorage(key) (key is null when another tab cleared
// storage), check() and polling() (the shared Agent Server checks) and
// dispose(), which activate() calls. Hiding "Running" and "Reading" also
// reads the agent status's statusOf(), and hears of status changes through
// its onStatus().
import { ownChange } from './dom.js';
import { STORAGE_KEY } from './storage.js';
import { loadSettings, saveSettings, settings } from './settings.js';
import { closeAudio, unlockAudio } from './audio.js';
import { checkMs, conversationLoader, throttle } from './checks.js';
import { watchAgentStatus } from './status.js';
import { watchUnread } from './unread.js';
import { watchCollapseActivity } from './collapse-activity.js';
import { watchResponsiveTables } from './tables.js';
import { installableApp } from './installable.js';
import { STYLE_SWITCHES, styleSwitch } from './styles.js';
import { appSidebarLink, SETTINGS_PAGE, settingsPage, watchCustomizeMenu } from './pages.js';
import { keyboardShortcuts } from './shortcuts.js';
import { swipeSidebar } from './swipe.js';
import { commandMenuConversations } from './command-menu.js';
import { pullToRefresh } from './pull-refresh.js';

// The running copy's dispose, on the page's window. Canvas disposes an app
// before activating it again; should a copy still be running anyway, the new
// one stops it first, as two copies folding the same chat would undo each
// other's work forever.
const INSTANCE = Symbol.for('openhands-extras');

export function activate(host) {
  if (host.apiVersion !== '1') {
    throw new Error(`Extras requires host API 1, got ${host.apiVersion}.`);
  }
  window[INSTANCE]?.();
  loadSettings();
  let disposed = false;
  // A switch can finish changing after the app is disposed, e.g. once you
  // answer a permission prompt.
  const settingsView = settingsPage(host, (next) => {
    if (disposed) return;
    saveSettings(next);
    each('refresh');
  });
  let unregisterSettings = null;
  let observer = null;
  // Hiding "Running" and "Reading" pulses on the open conversation's status.
  // The status and unread checks run together, so their loads share one
  // request.
  const loadConversations = conversationLoader(host);
  // Checks poll while any feature wants them to.
  let poll = 0;
  const features = [];
  // A feature's check that fails, e.g. with the Agent Server down, fails the
  // run, so the next ones wait longer.
  const checks = throttle(async () => {
    const results = await Promise.allSettled(features.map((feature) => feature.check?.()));
    clearTimeout(poll);
    poll = !disposed && features.some((feature) => feature.polling?.())
      ? setTimeout(checks.request, checkMs())
      : 0;
    const failed = results.find((result) => result.status === 'rejected');
    if (failed) throw failed.reason;
  }, checkMs);
  let agentStatus = null;
  let collapseActivity = null;
  // One feature failing doesn't stop the others, and is reported.
  function call(feature, method, ...args) {
    try {
      feature[method]?.(...args);
    } catch (error) {
      console.error(error);
    }
  }
  function each(method, ...args) {
    for (const feature of features) call(feature, method, ...args);
  }
  // Settings changed in another tab apply here too, as does clearing its
  // storage, whose key is then null.
  const onStorage = ({ key }) => {
    const changed = key === STORAGE_KEY || key === null;
    if (changed) loadSettings();
    each('onStorage', key);
    if (changed) each('refresh');
  };
  const onInput = () => {
    if (settings.notificationSounds) unlockAudio();
  };
  // One body observer for all: Canvas renders Customize's menu, re-renders
  // the chat as a run's events stream in, and may re-mount its themed root.
  // Changes to only our own elements are the features' doing, and would just
  // run them again for nothing. The rest are gathered and handed to the
  // features once per frame, before it's drawn.
  //
  // Canvas keeps rendering in a hidden tab, where nobody sees the page: only
  // the agent status hears of changes there, to check runs it follows, and
  // the rest catch up once the tab shows again.
  let missed = false;
  let pending = [];
  let frame = 0;
  const onFrame = () => {
    frame = 0;
    const records = pending;
    pending = [];
    each('onDomChange', records);
  };
  const onVisibility = () => {
    if (document.hidden || !missed) return;
    missed = false;
    each('onDomChange');
  };
  // Each feature cleans up even if one before it fails, whose error is then
  // passed on for Canvas to report.
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    if (window[INSTANCE] === dispose) delete window[INSTANCE];
    observer?.disconnect();
    window.cancelAnimationFrame(frame);
    document.removeEventListener('visibilitychange', onVisibility);
    checks.cancel();
    clearTimeout(poll);
    unregisterSettings?.();
    window.removeEventListener('storage', onStorage);
    for (const type of ['pointerdown', 'keydown']) {
      window.removeEventListener(type, onInput, true);
    }
    let failure = null;
    for (const feature of features) {
      try {
        feature.dispose?.();
      } catch (error) {
        failure ??= error;
      }
    }
    closeAudio();
    if (failure) throw failure;
  };
  // Should starting fail, what started stops, and Canvas reports why.
  try {
    // Before anything starts, as Canvas throws for a page its copy of the
    // manifest doesn't declare.
    unregisterSettings = host.registerPage(SETTINGS_PAGE, settingsView.mount);
    // Each feature is kept as it starts, so a later one failing stops it.
    for (const start of [
      () => watchCustomizeMenu(host),
      // The settings page's sidebar link is hidden.
      () => styleSwitch('sidebar', () => `${appSidebarLink(host.extension.name)} { display: none !important; }`),
      () => settingsView,
      ...Object.entries(STYLE_SWITCHES).map(([key, css]) => () => styleSwitch(key, css)),
      watchResponsiveTables,
      () => (agentStatus = watchAgentStatus(host, loadConversations, checks, () =>
        collapseActivity?.onStatus(),
      )),
      () => watchUnread(host, loadConversations, checks),
      () => installableApp(host),
      () => (collapseActivity = watchCollapseActivity((id) => agentStatus.statusOf(id))),
      () => keyboardShortcuts(host),
      () => commandMenuConversations(host),
      swipeSidebar,
      pullToRefresh,
    ]) {
      features.push(start());
    }
    window.addEventListener('storage', onStorage);
    for (const type of ['pointerdown', 'keydown']) {
      window.addEventListener(type, onInput, true);
    }
    each('refresh');
    observer = new MutationObserver((records) => {
      if (records.every(ownChange)) return;
      if (document.hidden) {
        missed = true;
        call(agentStatus, 'onDomChange');
      } else {
        pending.push(...records);
        frame ||= window.requestAnimationFrame(onFrame);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('visibilitychange', onVisibility);
  } catch (error) {
    try {
      dispose();
    } catch {
      // The error starting is the one to report.
    }
    throw error;
  }
  window[INSTANCE] = dispose;
  return dispose;
}
