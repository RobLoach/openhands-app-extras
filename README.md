# OpenHands App: Extras

An [OpenHands](https://www.openhands.dev/) Agent Canvas app that adds a few UI tweaks: agent status in your browser tab and app icon, desktop notifications, unread markers, keyboard shortcuts, and a quieter chat.

## Features

Every feature starts off, with **Check for changes every** at 10 seconds and **Font size** at Default. The settings page lists them under a heading for each group, laid out as Canvas's own settings pages are. A setting that does nothing without another is hidden until you turn that one on, and **Reset settings** turns everything back to its default.

### Chat

| Name | What it does |
| :-- | :-- |
| **Wide chat** | Lets the chat use the full width of the page. |
| **Focused new chat** | Hides the new chat page's "What do you want to work on?" heading and tagline. |
| **Collapse agent activity** | Folds "Running" and "Reading" chat entries into expandable "Thinking" entries. |
| **Responsive tables** | Wraps a table's cells when it's too wide for the chat, and stacks its rows if that's not enough. |
| **Keyboard shortcuts** | Get around with the keyboard. Press <kbd>?</kbd> to see the keys. |

#### Keyboard shortcuts

| Keys | What it does |
| :-- | :-- |
| <kbd>?</kbd> | Shows the shortcuts. <kbd>Esc</kbd> closes them. |
| <kbd>/</kbd> | Focuses the message box. |
| <kbd>Alt</kbd>+<kbd>↑</kbd> | Opens the previous conversation in the sidebar. |
| <kbd>Alt</kbd>+<kbd>↓</kbd> | Opens the next conversation in the sidebar. |
| <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>↓</kbd> | Opens the next conversation waiting for your confirmation, or else the next unread one. |
| <kbd>Alt</kbd>+<kbd>J</kbd> | Jumps to the latest message, as Canvas's own button does once you scroll up. On a Mac, <kbd>⌥</kbd>+<kbd>J</kbd> works outside the message box. |
| <kbd>Alt</kbd>+<kbd>N</kbd> | Starts a new chat. On a Mac, <kbd>⌥</kbd>+<kbd>N</kbd> works outside the message box. |
| <kbd>Alt</kbd>+<kbd>Delete</kbd> | Deletes the open conversation, once you say Yes in a dialog like Canvas's own, then opens the next one. On a Mac, <kbd>⌥</kbd>+<kbd>⌫</kbd> works too, outside the message box. |
| <kbd>F2</kbd> | Renames the open conversation, with its title selected to type over. <kbd>Enter</kbd> saves it. |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>K</kbd> | Opens Canvas's command menu, e.g. to toggle the sidebar. |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>Enter</kbd> | Approves the agent's pending action, in Canvas. |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>Shift</kbd>+<kbd>Backspace</kbd> | Rejects the agent's pending action, in Canvas. |

On a Mac, <kbd>Alt</kbd> is <kbd>⌥</kbd>. <kbd>Alt</kbd>+<kbd>↑</kbd>/<kbd>↓</kbd>, <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>↓</kbd>, <kbd>Alt</kbd>+<kbd>J</kbd>, <kbd>Alt</kbd>+<kbd>N</kbd>, <kbd>Alt</kbd>+<kbd>Delete</kbd> and <kbd>F2</kbd> work from the message box too, but not from other fields. Canvas's own <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>K</kbd> menu covers the rest.

### Sidebar

| Name | What it does |
| :-- | :-- |
| **Hide command search** | Hides the "Search commands" button at the top of the sidebar. <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>K</kbd> still opens the command menu. |
| **Hide update notice** | Hides the "New Version Available" box at the bottom of the sidebar. |
| **Conversations in command menu** | Lets Canvas's <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>K</kbd> menu find the sidebar's conversations by their titles, after its own results. <kbd>↓</kbd> from its last result moves on to them, and <kbd>Enter</kbd> or a click opens one. |
| **Swipe sidebar and panel** | On touch screens, a swipe right from the screen's left edge, or anywhere on a conversation's chat or the New chat page, opens the sidebar, and a swipe left on it closes it. A swipe left on the chat opens the side panel, and a swipe right closes it: on the chat, or where the panel is a page of its own, from the screen's edge or the panel's top bar. A quick flick works too. In Safari's tabs, the browser may take an edge swipe as Back first. |

### Notifications

| Name | What it does |
| :-- | :-- |
| **Tab status** | Shows the agent's status in the tab's title and icon, and counts the conversations that need your input on the installed app's icon. |
| **Desktop notifications** | Notifies you when the agent is done or needs you while you're away. **Send a test notification** shows one. |
| **Notification sounds** | Plays a sound when the agent needs your OK while you're away, even with **Desktop notifications** off. **Play chime** plays it. |
| **Unread markers** | Marks the conversations in the sidebar that changed since you last looked. |
| **Check for changes every** | How often the settings above, and **Collapse agent activity**, ask the Agent Server for changes: from every 5 seconds to every 6 hours, every 10 seconds by default, or **Disabled** to never ask. Shows while one of them is on. |

### Accessibility

| Name | What it does |
| :-- | :-- |
| **Font size** | Makes Canvas's text, and the space around it, smaller or larger, from 75% to 150%, on top of your browser's own font size. |
| **Reduce motion** | Stops Canvas's spinners, pulses, fades and slides, whatever your system's motion setting. |
| **Clear links and focus** | Underlines every link, not only on hover, and outlines what has keyboard focus in a thick ring. |
| **Bigger tap targets** | Makes buttons and sidebar rows at least 44 pixels tall on touch screens. |

### Phone and app

| Name | What it does |
| :-- | :-- |
| **Installable app** | Lets your browser install Canvas as an app, with New chat and Settings shortcuts and a title bar in Canvas's colours, clear of notches and home indicators. |
| **Mobile fixes** | On phones and tablets, keeps the message box above the browser's toolbar, opens the sidebar across the whole screen without conversation previews running off it, shows buttons that otherwise only appear on hover, keeps Canvas's dialogs on screen, scrolling when they're taller, and stops the Automate tabs cutting off their names. In the installed app, which has no reload button, pulling down from the top of the page reloads it, unless the message box holds a message you haven't sent. |


## Install

Extras is checked against Agent Canvas with OpenHands Agent Server 1.59. It needs a local Agent Server, as Canvas doesn't offer apps on OpenHands Cloud backends.

1. Visit **Customize > Apps** (`/apps`)
2. Click **Add app** at the top right
3. For the App source, enter:
   ```
   github:RobLoach/openhands-app-extras
   ```
4. Click **Install**
5. **Enable** the Extras app
6. Open **Customize > Extras**, under Apps, and turn on the features you want

## Development

Feel free to propose more features in the issue queue.

- The app's source is in [`src/`](src), one module per feature, from [`src/index.js`](src/index.js). Canvas loads an app from one file, so `npm run build` bundles them with Rollup into [`extension.js`](extension.js), which is checked in. `npm test` builds it first, and CI checks it matches `src/`.
- The settings page is an app page, which Canvas serves at `/extensions/openhands-app-extras/settings`, as it has no way for an app to add a page under Customize. The app adds the settings page to Customize's menu itself, and hides its own sidebar link.
- Canvas has no app API for settings, tab titles or page styles yet. The app works with Canvas's markup directly (its app card, chat, sidebar and title), so an OpenHands update that changes it can break a feature.
- Settings, runs that ended while you were away, what you've read and the conversation you're looking at are kept in the browser's `localStorage`, under `openhands-extras:settings`, `:unseen`, `:read` and `:viewing`, so they're per browser rather than per backend.
- Only while a feature that needs it is on (**Collapse agent activity**, **Tab status**, **Desktop notifications**, **Notification sounds** or **Unread markers**), the app asks the Agent Server about conversations. That's at most once per **Check for changes every**, in one request shared by all of them, and that often while a run is going, or while **Tab status** or **Unread markers** is on. **Tab status** also asks for the count of conversations that need you, at most that often. Unread markers ask for new sidebar conversations and the open one by id, as the Agent Server sends each one's whole history of costs, and at most once a minute for the most recently updated conversations, ten at a time and at most ten pages, to catch changes to the rest. They stop while the tab is hidden. While the Agent Server can't be reached, each failed check doubles the wait before the next, up to five minutes, and the first one that gets through goes back to the usual pace. <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>↓</kbd> makes one search of the Agent Server each time you press it.

### Tests

The tests run `extension.js` against a Canvas-like page in [jsdom](https://github.com/jsdom/jsdom) with Node's built-in test runner. They need Node 22.13 or 24 and newer.

```
npm ci
npm test
```

GitHub Actions runs them on every pull request and push to `master`.

`npm run check:canvas` opens a running Agent Canvas (`CANVAS_URL`, http://localhost:8000 by default, with the session key from `CANVAS_API_KEY` or `~/.openhands/agent-canvas/api-key.txt`) in Playwright's Chromium and reports which of the selectors the app depends on still match, without changing anything. It's not part of `npm test`; set `CANVAS_CONVERSATION` to a conversation id to check one other than the sidebar's first.

### Releases

1. Bump `"version"` in [`canvas-extension.json`](canvas-extension.json)
2. Merge it to `master`

Once the tests pass, GitHub Actions tags `v<version>` and publishes a release, whose generated notes are the changelog.

## License

[MIT](LICENSE)
