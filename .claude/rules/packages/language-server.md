---
paths:
  - "packages/language-server/**"
---

# @xaendar/language-server

LSP server (`vscode-languageserver`) for templates, used by `vscode-client` and, bundled, by `plugins/xaendar`.

- Only `file:` documents count: the selector of `vscode-client` names the scheme, and the server leaves out the others (the `git:` copies of a diff would replace the overlay of the file).
- On synchronized `.xd.component.ts` files it also publishes the decorators' diagnostics (`validateComponent`). Only templates reach `validate` (`_getAnalysis` returns nothing for a component file): their empty diagnostics would replace the decorators'.
- The server registers its file watchers itself (`WATCHERS`, `client/registerCapability`), the VS Code client declares none: created and deleted files and folders (`**/*`: a folder moved or deleted is reported alone, `indexFolder`/`removeFolder`), changes of TS files, templates, stylesheets, `xaendar.json` and `tsconfig*.json`/`jsconfig*.json`. A client that cannot register them (the Claude plugin) gets `validate` looking for the components next to a template the index lacks.
- Open documents are overlaid (`setDocumentOverlay`, removed on close), templates as TS files: `getComponentParts` reads a child template with its unsaved text. A template edited, saved, created, deleted or closed revalidates the open templates listing it in their analysis `dependencies` (their `exportparts` read its parts), through `_scheduleDependentTemplates`, which a TS change uses too.
- A `xaendar.json` or `tsconfig.json` change revalidates open templates and component files (a `tsconfig.json` one also drops the cached analyses, whose language service the next analysis disposes); other TS files are only watched, so a component in a file without the suffix is reported by the build only.
- Workspace folders added or removed later are indexed or forgotten (`onDidChangeWorkspaceFolders`).
- Nothing a handler or a debounced validation throws may escape: `TextDocuments` and the `Debouncer` drop the promises, and an unhandled rejection ends the process (VS Code stops restarting it after a few crashes). They log it with `_logError`.
