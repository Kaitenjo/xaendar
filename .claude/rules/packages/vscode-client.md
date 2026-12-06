---
paths:
  - "packages/vscode-client/**"
---

# @xaendar/vscode-client

The VS Code extension (`src/lib/extension.ts`). Launches `language-server` via `vscode-languageclient` as an external process. No `@xaendar/*` package dependency. Its `documentSelector` names the `file` scheme; it declares no file watchers: the server registers them.
