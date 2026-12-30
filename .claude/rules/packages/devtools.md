---
paths:
  - "packages/devtools/**"
---

# @xaendar/devtools

The devtools of an application in development: the **agent** (`src`), which runs in the page, and the **panel** (`panel`), an application of Xaendar in a frame of its own. `xd start` adds both; a build for production holds neither.

- The agent imports neither `core` nor `di` but for their types: `startDevtools(load, { panel })` loads `@xaendar/core/devtools` and `@xaendar/di/devtools`, the copies of the application, with the function of the module the dev server writes. A copy of its own would read none of its signals. Its peers, `di` optional, are there for those types.
- `startDevtools` runs before the application, whose `loadSignals()` core needs to be evaluated: it sets `globalThis.__XAENDAR_DEVTOOLS__` (`hook`, which core reads; `names`, which the modules call, kept until the agent exists) and loads the runtime once a panel connects **and** `Signal` exists. It never calls `loadSignals()` itself: an application forgetting it would work in development only.
- What reads the runtime belongs to `core/devtools` and `di/devtools`; the agent never reads a private field of theirs.
- The agent and the panel exchange the plain messages of `types/agent-message.type.ts` and `types/panel-message.type.ts`, in an `Envelope` telling them from the ones of the application. No value of the application leaves the page: `describeValue` writes a `ValueView`, whose members are sent only for the places the panel expanded (`ValuePath`), kept by the agent so that a refresh keeps them.
- The agent reads the page every second, on the thread of the application: what it lists of a value and of the signals an effect read has a limit applied before listing (`MAX_ENTRIES`, `MAX_JSON`, `MAX_SOURCES`, `MAX_ELEMENT_SOURCES`), and a computed signal is followed once for each element. `toText` never throws: `Recorder` calls it in the `set` of the application.
- Nothing of the application runs to be shown but its computed signals: a getter is named, never called.
- With no panel connected the agent only collects the mismatches of the hydration. Connected, it reads the page again 100 ms after an effect or a connection and every second (an element removed runs neither), sending a message only when it changed. `Recorder` wraps `Signal.State.prototype.set` only while recording.
- `Overlay` accepts messages from its frame and from the window itself (the script of the browser extension), never from another window. A panel is a window in `_connected`; the agent hears `disconnect` once the last one left.
- The panel (`panel/src`) is built by the CLI into `dist/@xaendar/devtools/panel` (`npm run build:devtools`, or `build:projects` through `xaendar.panel` of the `package.json`), where the dev server of the repository finds it too. One `PanelStore`, given by the root injector, holds what the agent sent; the values are rows of a list (`toValueRows`), not components in components. It serves the page and the extension alike: `connectPanel` tells them apart (`chrome.devtools`). Its texts are in English only, as the ones of the runtime.
- The browser extension (`extension`, Manifest V3, Chrome and Firefox) is the folder of the panel: the build of the panel adds the manifest (with the version of the package), `devtools.js` and `content.js`, so the published package holds it, loaded unpacked from `node_modules/@xaendar/devtools/panel`. It has no background script and no permission but its script in the pages of `localhost`: `content.ts` carries the messages between the window and the panel. The page opens the connection (`runtime.connect`, which reaches every panel open; each keeps the one of its `tabId`), on the `ready` of the agent or when the panel opens, which says so with `inspectedWindow.eval`. With no panel open the browser ends the connection at once.
- The specs of the modules of the panel run with the ones of the packages, under the coverage; the ones of its components (`*.component.spec.ts`) with `npm test --prefix packages/devtools/panel`.
- The components of the specs of the agent are written with decorators: its specs run in the `directives` project of Vitest.
