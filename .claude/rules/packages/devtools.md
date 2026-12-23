---
paths:
  - "packages/devtools/**"
---

# @xaendar/devtools

The devtools of an application in development: the **agent** (`src`), which runs in the page, and the **panel** (`panel`), an application of Xaendar in a frame of its own. `xd start` adds both; a build for production holds neither.

- The agent imports neither `core` nor `di` but for their types: `startDevtools(core, di, { panel })` receives `@xaendar/core/devtools` and `@xaendar/di/devtools` from the module the dev server writes, the copies of the application. A copy of its own would read none of its signals. Its peers, `di` optional, are there for those types.
- What reads the runtime belongs to `core/devtools` and `di/devtools`; the agent never reads a private field of theirs.
- The agent and the panel exchange the plain messages of `types/agent-message.type.ts` and `types/panel-message.type.ts`, in an `Envelope` telling them from the ones of the application. No value of the application leaves the page: `describeValue` writes a `ValueView`, whose members are sent only for the places the panel expanded (`ValuePath`), kept by the agent so that a refresh keeps them.
- Nothing of the application runs to be shown but its computed signals: a getter is named, never called.
- With no panel connected the agent only collects the mismatches of the hydration. Connected, it reads the page again 100 ms after an effect or a connection and every second (an element removed runs neither), sending a message only when it changed. `Recorder` wraps `Signal.State.prototype.set` only while recording.
- `Overlay` accepts messages from its frame and from the window itself (the content script of the browser extension), never from another window. A panel is a window in `_connected`; the agent hears `disconnect` once the last one left.
- The components of the specs of the agent are written with decorators: its specs run in the `directives` project of Vitest.
