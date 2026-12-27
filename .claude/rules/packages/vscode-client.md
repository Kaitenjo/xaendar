---
paths:
  - "packages/vscode-client/**"
---

# @xaendar/vscode-client

The VS Code extension (`src/lib/extension.ts`). Launches `language-server` via `vscode-languageclient` as an external process. No `@xaendar/*` package dependency. Its `documentSelector` names the `file` scheme; it declares no file watchers: the server registers them. Its `engines.vscode` accepts no version older than the one `vscode-languageclient` requires (the client throws at activation on one): the build checks it (`assertVscodeEngine` in `schematics/src/lib/build-extension.ts`). The server runs on the Node inside VS Code, or on the one of a remote host: `npm run check:language-server`, after `build:projects`, opens a template in it on the Node running it, and `ci.yml` runs it on the Node of the oldest VS Code accepted too. The client and the server are published minified, without their source maps (`.vscodeignore`), which stay in `dist/@xaendar/vscode-client`; `npm run build:watch:extension` leaves them readable.

The grammar (`syntaxes/xaendar-template.tmLanguage.json`) is injected into every HTML document but comments, the content of `<style>`/`<script>` (`-meta.embedded.block`: CSS and JavaScript keep their grammars, a template cannot hold them) and its own constructs; the value of a `style` attribute (`meta.embedded.line.css`) keeps its interpolations. `xaendar-template.tmLanguage.spec.ts` checks it with minimal grammars shaped like the ones of VS Code.
