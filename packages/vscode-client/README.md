# Xaendar for Visual Studio Code

Language support for [Xaendar](https://github.com/Kaitenjo/xaendar) templates, the declarative Web Components framework that extends HTML5.

## Features

- Syntax highlighting of the template language: control flow (`@if`, `@for`, …), bindings, events, interpolations and element refs.
- Completion and diagnostics, powered by the Xaendar language server.
- Auto-import of the components used in a template.
- Template formatting. The templates have a language of their own, *Xaendar Template*, so the other HTML files keep the formatter you chose for them.
- The completions, the hover, the outline, the Emmet abbreviations, the closing and the renaming of the tags of VS Code for HTML.
- Design tokens (`tokens` in `xaendar.json`): completion, values on hover, definition and warnings, in the templates and in the stylesheets.

The extension activates on templates, TypeScript and CSS (Sass, Less, Stylus and PostCSS too) files, and starts its language server only where it finds an `xaendar.json`, a template or a component file. In a folder you have not trusted the server stays off, since it runs the compiler extensions of the project: the templates keep their colors and what VS Code gives HTML, and are not formatted.

## Commands

| Command | Description |
| --- | --- |
| `Xaendar: Restart Language Server` | Stops the language server, also one that no longer answers, and starts another. It is there once the server has started. |

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `xaendar.format.printWidth` | `120` | Width, in columns, a line of a template should stay within when it is formatted. |

The settings written under `"[html]"` do not reach the templates: write theirs under `"[xaendar-template]"`.

## License

MIT
