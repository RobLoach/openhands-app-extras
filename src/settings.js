// The settings: each feature's switch, kept in localStorage.

import { installProblem } from './canvas.js';
import { readJson, STORAGE_KEY, writeJson } from './storage.js';
import { unlockAudio } from './audio.js';
import {
  notificationProblem,
  requestNotificationPermission,
} from './notifications.js';

// A switch with options is a choice between them instead, starting at its
// default. check() says why a switch can't work, e.g. after a permission was
// revoked; enable(), which defaults to check(), may also ask the browser for
// what it needs.
// status marks a feature that needs conversation statuses.
// The settings page lists them under their group, in this order.
export const SWITCH_GROUPS = ['Chat', 'Sidebar', 'Notifications', 'Accessibility', 'Phone and app'];
export const SWITCHES = [
  {
    key: 'wideChat',
    group: 'Chat',
    label: 'Wide chat',
    description: 'Let the chat use the full width of the page.',
  },
  {
    key: 'focusedNewChat',
    group: 'Chat',
    label: 'Focused new chat',
    description: 'Hide the heading and tagline on the new chat page.',
  },
  {
    key: 'collapseActivity',
    group: 'Chat',
    status: true,
    label: 'Collapse agent activity',
    description: 'Fold the agent\'s steps into a "Thinking" entry you can open.',
  },
  {
    key: 'responsiveTables',
    group: 'Chat',
    label: 'Responsive tables',
    description: 'Fit wide tables to the chat.',
  },
  {
    key: 'keyboardShortcuts',
    group: 'Chat',
    label: 'Keyboard shortcuts',
    description: 'Get around with the keyboard (press ? to see the keys).',
  },
  {
    key: 'hideCommandSearch',
    group: 'Sidebar',
    label: 'Hide command search',
    description: 'Hide the Search commands button. Ctrl+K still opens it.',
  },
  {
    key: 'hideUpdateNotice',
    group: 'Sidebar',
    label: 'Hide update notice',
    description: 'Hide the New Version Available box in the sidebar.',
  },
  {
    key: 'commandMenuConversations',
    group: 'Sidebar',
    label: 'Conversations in command menu',
    description: "Find the sidebar's conversations in the Ctrl+K command menu.",
  },
  {
    key: 'swipeSidebar',
    group: 'Sidebar',
    label: 'Swipe sidebar and panel',
    description: 'Swipe the sidebar and side panel open and closed.',
  },
  {
    key: 'tabStatus',
    group: 'Notifications',
    status: true,
    label: 'Tab status',
    description: "Show the agent's status in the tab and on the app icon.",
  },
  {
    key: 'notifications',
    group: 'Notifications',
    status: true,
    label: 'Desktop notifications',
    description: 'Notify you when the agent is done or needs you while away.',
    check: notificationProblem,
    enable: requestNotificationPermission,
  },
  {
    key: 'notificationSounds',
    group: 'Notifications',
    status: true,
    label: 'Notification sounds',
    description: "Play a sound when the agent needs your OK while you're away.",
    enable: unlockAudio,
  },
  {
    key: 'unreadMarkers',
    group: 'Notifications',
    label: 'Unread markers',
    description: 'Mark chats in the sidebar that changed since you last looked.',
  },
  {
    key: 'checkInterval',
    group: 'Notifications',
    label: 'Check for changes every',
    description: 'How often to look for new activity.',
    // Choices as [value, label, the time between checks in ms]. Disabled
    // never checks.
    options: [
      ['off', 'Disabled', Infinity],
      ['5s', '5 seconds', 5000],
      ['10s', '10 seconds', 10000],
      ['20s', '20 seconds', 20000],
      ['30s', '30 seconds', 30000],
      ['1m', '1 minute', 60000],
      ['2m', '2 minutes', 120000],
      ['3m', '3 minutes', 180000],
      ['5m', '5 minutes', 300000],
      ['10m', '10 minutes', 600000],
      ['30m', '30 minutes', 1800000],
      ['1h', '1 hour', 3600000],
      ['6h', '6 hours', 21600000],
    ],
    default: '10s',
  },
  {
    key: 'fontSize',
    group: 'Accessibility',
    label: 'Font size',
    description: 'Make text and spacing smaller or larger.',
    // Choices as [value, label, the page's root font size].
    options: [
      ['smallest', 'Smallest', '75%'],
      ['smaller', 'Smaller', '87.5%'],
      ['small', 'Small', '93.75%'],
      ['default', 'Default', null],
      ['large', 'Large', '112.5%'],
      ['larger', 'Larger', '125%'],
      ['largest', 'Largest', '150%'],
    ],
    default: 'default',
  },
  {
    key: 'reduceMotion',
    group: 'Accessibility',
    label: 'Reduce motion',
    description: "Stop Canvas's spinners, pulses, fades and slides.",
  },
  {
    key: 'clearFocus',
    group: 'Accessibility',
    label: 'Clear links and focus',
    description: 'Underline links and outline what the keyboard is on.',
  },
  {
    key: 'biggerTapTargets',
    group: 'Accessibility',
    label: 'Bigger tap targets',
    description: 'Make buttons and rows easier to tap on touch screens.',
  },
  {
    key: 'installableApp',
    group: 'Phone and app',
    label: 'Installable app',
    description: 'Let your browser install Canvas as an app.',
    check: installProblem,
  },
  {
    key: 'mobileFixes',
    group: 'Phone and app',
    label: 'Mobile fixes',
    description: 'Make Canvas work better on phones and tablets.',
  },
];
const DEFAULT_SETTINGS = Object.fromEntries(
  SWITCHES.map((item) => [item.key, item.options ? item.default : false]),
);

export let settings = DEFAULT_SETTINGS;

// What the chosen option of a switch with options stands for, e.g. the time
// between checks.
export const optionValue = (key) =>
  SWITCHES.find((item) => item.key === key)
    .options.find(([value]) => value === settings[key])?.[2];

// Each switch's stored value, or its default where there's none, or it's
// not one of its choices.
export function loadSettings() {
  const stored = readJson(STORAGE_KEY, {});
  settings = Object.fromEntries(
    SWITCHES.map((item) => {
      const value = stored?.[item.key];
      const valid = item.options
        ? item.options.some(([option]) => option === value)
        : typeof value === 'boolean';
      return [item.key, valid ? value : DEFAULT_SETTINGS[item.key]];
    }),
  );
}

// Saves the settings, or with none, removes them, turning every feature off.
export function saveSettings(next) {
  settings = next ?? DEFAULT_SETTINGS;
  writeJson(STORAGE_KEY, next ?? null);
}
