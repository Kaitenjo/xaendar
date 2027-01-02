# Xaendar

**Declarative Web Components with fine-grained reactivity.**

Xaendar is a TypeScript framework for building native Web Components. A component is a class plus a template written in an extended HTML5 syntax. The compiler turns each template into code that creates its DOM once, and every element, attribute and text node follows the exact signals its expression reads, while the variables of the template (`@for` items, `@let`, template parameters) are plain values. There is no virtual DOM and no component re-render: when a signal changes, only the nodes that depend on it are updated.

## Highlights

- **Real custom elements.** Every component extends `HTMLElement`, renders into its own shadow root and works anywhere: with any other framework, or with none.
- **No virtual DOM.** Templates compile to imperative code that creates the DOM once and updates single nodes afterwards.
- **Signals.** State is held in signals based on the [TC39 Signals proposal](https://github.com/tc39/proposal-signals), with `computed` values and `effect`s disposed with the component.
- **Type-checked templates.** Bindings, events, `$event` and the inputs of child components are checked against the component class at build time.
- **Familiar decorators.** `@WebComponent`, `@Property` for inputs, `@Event` for outputs, `@Query` for the elements of the shadow DOM and of the projected content, `@HostAttribute` and `@HostListener` for the host element.
- **Directives.** Attribute directives (`@@name`) add behavior to an element, structural directives (`*name`) decide whether it exists.
- **Tooling included.** A Vite plugin, a CLI that scaffolds, serves, builds and tests projects, a language server in a VS Code extension and, with `xd language-server`, in the other editors, and Sass and Less support.

## A quick look

```ts
// counter.xd.component.ts
import { CustomElement, Event, Output, Property, WebComponent, type InputSignal } from '@xaendar/core';
import { signal } from '@xaendar/reactivity';

@WebComponent({
  selector: 'my-counter',
  styleUrl: './counter.xd.component.css',
  templateUrl: './counter.xd.component.html'
})
export class CounterComponent extends CustomElement {
  @Property(1)
  public accessor step!: InputSignal<number>;

  @Event()
  public accessor changed!: Output<number>;

  public readonly count = signal(0);

  public increment(): void {
    this.count.update(count => count + this.step());
    this.changed.dispatch(this.count());
  }
}
```

```html
<!-- counter.xd.component.html -->
<p class.even="{count() % 2 === 0}">You clicked { count() } times.</p>
<button (click)="increment()">Add { step() }</button>

@if (count() >= 10) {
  <p>That's a lot of clicks.</p>
}
```

A parent template imports the component and uses it like any other element:

```html
@import { CounterComponent } from './counter/counter.xd.component';

<my-counter step="{ 2 }" (changed)="log($event.detail)" />
```

When `count` changes, the runtime updates the text node of the first paragraph, its `even` class and the `@if` block, and nothing else.

## Getting started

Xaendar runs on Node 22 (from 22.18), 24 (from 24.11), and 26 or later: `node --version` tells yours. The applications run in Chrome and Edge from 125, Firefox from 126 and Safari from 17.4; the ones with the router in Firefox from 147 and Safari from 26.2.

```bash
# Install the CLI once, globally
npm install --global @xaendar/cli

# Scaffold a project: it asks for the stylesheet format (CSS, SCSS, Sass or Less)
xd new my-app
# or, without installing the CLI: npm create xaendar my-app
# (its options follow a --, as in npm create xaendar my-app -- --ssr --routing)

# Start the dev server on http://localhost:4200
cd my-app
npm start
```

| Command | What it does |
| --- | --- |
| `xd new <name>` | Scaffolds a project and installs its dependencies |
| `xd generate component <selector>` (`xd g c`) | Generates a component: class, template, stylesheet and spec |
| `xd start` | Starts the Vite dev server, with the devtools in the page |
| `xd build` | Type-checks the templates and builds the project for production |
| `xd test` | Runs the specs of the project with Vitest |

Without the global CLI, run them in the project as `npx --no xd …`, which takes the CLI installed there: the package named `xd` on npm is not ours.

## Packages

| Package | Description |
| --- | --- |
| [`@xaendar/core`](packages/core) | Runtime: `CustomElement`, the decorators, directives, queries and the template runtime. The signals live in `@xaendar/reactivity` |
| [`@xaendar/reactivity`](packages/reactivity) | The signals, for the components and without them: `signal`, `computed`, `effect`, `watch`, `until`, `untracked` and `resource`, `debounced` and `throttled`, and the signals made from events, observables, streams and stores, read by calling them, on the TC39 `Signal`. |
| [`@xaendar/signals`](packages/signals) | Signal polyfill based on the TC39 proposal, installed with `loadSignals()` |
| [`@xaendar/di`](packages/di) | Dependency injection for any web component: `DIToken`, `@Provide`, `@Inject`, `inject()`, values looked up the tree through the shadow roots, a root per document (and per page on the server) |
| [`@xaendar/router`](packages/router) | Router on the Navigation API, independent of core: routes as data (nested, lazy), the URL as signals (`params()`, `query()`, `data()`), `navigate` with hidden data, `force` and query handling, `<xd-router-outlet>`, and the compiler extension (`@xaendar/router/compiler`) that completes and checks the targets of the links and warns about the table |
| [`@xaendar/router-directives`](packages/router-directives) | `@@routerLink`, the link to a route of `@xaendar/router`: its `href` with the base and the query, the active class and `aria-current`, the options of a navigation, and `@@prefetch`, loading the page of a link before it is followed, on any element |
| [`@xaendar/http`](packages/http) | `httpRequest()`, a resource fetching a request (JSON, `HttpError` for a failed status), and `HttpClient`, with interceptors given through DI; on the server it resolves URLs against the origin of the site, forwards the cookies of the page to it only, and transfers the responses to the browser |
| [`@xaendar/i18n`](packages/i18n) | The locale as a signal (`locale`, `setLocale`) and formatters of numbers, currencies, percentages, dates, relative times, lists and plural forms over `Intl`, which follow it and are cached per locale and options, and the compiler extension (`@xaendar/i18n/compiler`) giving the templates the `i18n` attribute that marks their messages, translated by a build for each language or by one build that changes language in place (`startI18n`). |
| [`@xaendar/directives`](packages/directives) | Built-in directives: `@@animation`, `@@sharedElement`, `@@virtualRows`, `@@class`, `@@style`, `@@innerHtml`, `@@componentOutlet`, `@@portal`, `@@rovingFocus`, `@@typeahead`, `@@focusTrap` |
| [`@xaendar/forms`](packages/forms) | `FormAssociatedDirective` (a component as a field of the native forms), `FormFieldDirective` (states, validators and errors, on native fields and components), `FieldValueDirective` (a native field and a signal on the same value), `FormStateDirective` (a form sent once valid, with the errors of the server), the standard validators, `asyncValidator` (a check the server answers) |
| [`@xaendar/compiler`](packages/compiler) | Template lexer, parser, type-checker and code generator |
| [`@xaendar/ssr`](packages/ssr) | Server rendering runtime: `renderToString` renders components to HTML with Declarative Shadow DOM, `loadServerDom()` (`@xaendar/ssr/dom`) provides the DOM on the server |
| [`@xaendar/ssr-compiler`](packages/ssr-compiler) | Compiles templates into functions writing HTML on the server |
| [`@xaendar/build-tools`](packages/build-tools) | Vite plugin that compiles templates and stylesheets and type-checks the project |
| [`@xaendar/cli`](packages/cli) | The `xd` command line interface |
| [`create-xaendar`](packages/create-xaendar) | What `npm create xaendar` runs: `xd new`, without installing the CLI first |
| [`@xaendar/devtools`](packages/devtools) | The devtools `xd start` adds to the page, and the browser extension showing the same panel: component tree, signals, updates and what they cost, providers, hydration |
| [`@xaendar/eslint-plugin`](packages/eslint-plugin) | ESLint rules for the mistakes with signals, effects and HTML that TypeScript accepts |
| [`@xaendar/design-tokens`](packages/design-tokens) | Design tokens of a project built by Vite, with Xaendar or any other framework: linked to its pages, their names checked |
| [`@xaendar/pwa`](packages/pwa) | An application built by Vite, with Xaendar or any other framework, usable offline and installable: a service worker storing the files of the build, updates the page is told of, the web app manifest checked |
| [`@xaendar/storybook`](packages/storybook) | The components of a project in Storybook, one story per state: inputs changed from a panel, events logged, a reference page read from the sources |
| [`@xaendar/language-core`](packages/language-core) | Language service features: diagnostics, completions, hover, go to definition, semantic tokens |
| [`@xaendar/language-server`](packages/language-server) | LSP server for `.xd.component.html` templates, which `xd language-server` starts |
| [`@xaendar/vscode-client`](packages/vscode-client) | VS Code extension that runs the language server |
| [`@xaendar/common`](packages/common), [`@xaendar/types`](packages/types) | Shared models, utilities and TypeScript types |
| [`@xaendar/internals`](packages/internals) | Logic shared by the packages (styling and HTML rules, key events, models, custom element names): not a public API |

A [Claude Code plugin](plugins/xaendar) with a Xaendar skill, commands and a reviewer agent is also available.

## Documentation

The documentation site is written in Xaendar itself and lives in [`src/docs`](src/docs). It is bilingual (English and Italian) and covers components, templates, signals, directives, patterns, the API reference and the error messages, with live examples shown next to their source.

It is a separate npm project, run by the `xd` CLI from the sources of this repository. To run it locally:

```bash
npm ci --ignore-scripts                     # the dependencies of the monorepo
npm ci --ignore-scripts --prefix src/docs   # the dependencies of the site
npm start                                   # http://localhost:4200
```

## Contributing

[`CONTRIBUTING.md`](CONTRIBUTING.md) tells how to run the specs and to send a change. A bug goes to the [issues](https://github.com/Kaitenjo/xaendar/issues/new/choose), whose form asks for the versions and an example.

## Security

To report a vulnerability, use [GitHub's private form](https://github.com/Kaitenjo/xaendar/security/advisories/new), never a public issue.

[`SECURITY.md`](SECURITY.md) lists the attacks we ran against the packages, what held, what we fixed and what stays with the application.

## License

[MIT](LICENSE)
