---
paths:
  - "packages/vscode-client/**"
---

# @xaendar/vscode-client

The VS Code extension (`src/lib/extension.ts`). Launches `language-server` via `vscode-languageclient` as an external process. No `@xaendar/*` package dependency. Its `documentSelector` names the `file` scheme; it declares no file watchers: the server registers them.

The grammar (`syntaxes/xaendar-template.tmLanguage.json`) is injected into every HTML document but comments, the content of `<style>`/`<script>` (`-meta.embedded.block`: CSS and JavaScript keep their grammars, a template cannot hold them) and its own constructs; the value of a `style` attribute (`meta.embedded.line.css`) keeps its interpolations. `xaendar-template.tmLanguage.spec.ts` checks it with minimal grammars shaped like the ones of VS Code.
