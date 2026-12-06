---
paths:
  - "packages/language-server/**"
---

# @xaendar/language-server

LSP server (`vscode-languageserver`) for templates, used by `vscode-client` and, bundled, by `plugins/xaendar`.

- Only `file:` documents count: the selector of `vscode-client` names the scheme, and the server leaves out the others (the `git:` copies of a diff would replace the overlay of the file).
- On synchronized `.xd.component.ts` files it also publishes the decorators' diagnostics (`validateComponent`). Only templates reach `validate` (`_getAnalysis` returns nothing for a component file): their empty diagnostics would replace the decorators'.
- A `xaendar.json` change revalidates open templates and component files; other TS files are only watched, so a component in a file without the suffix is reported by the build only.
- Nothing a handler or a debounced validation throws may escape: `TextDocuments` and the `Debouncer` drop the promises, and an unhandled rejection ends the process (VS Code stops restarting it after a few crashes). They log it with `_logError`.
