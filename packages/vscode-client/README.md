# Xaendar for Visual Studio Code

Language support for [Xaendar](https://github.com/Kaitenjo/xaendar) templates, the declarative Web Components framework that extends HTML5.

## Features

- Syntax highlighting of the template language: control flow (`@if`, `@for`, …), bindings, events, interpolations and element refs.
- Completion and diagnostics, powered by the Xaendar language server.
- Auto-import of the components used in a template.
- Template formatting.
- Design tokens (`tokens` in `xaendar.json`): completion, values on hover, definition and warnings, in the templates and in the stylesheets.

The extension activates on HTML, TypeScript and CSS (Sass, Less, Stylus and PostCSS too) files.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `xaendar.format.printWidth` | `120` | Width, in columns, a line of a template should stay within when it is formatted. |

## License

MIT
