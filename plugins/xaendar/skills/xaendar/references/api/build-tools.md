# `@xaendar/build-tools`

The Vite plugin and the library build.


### xaendarPlugin (function)

```ts
xaendarPlugin({ customElements?: readonly string[]; strictEvents?: boolean; security?: { urls?: 'off' | 'warn' | 'remove'; resourceUrls?: 'off' | 'warn' | 'remove'; trustedOrigins?: readonly string[]; rejectUnsafeBindings?: boolean }; ssr?: { entry: string }; libraries?: XaendarLibraryOptions[] }?): Plugin
```

The Vite plugin `xd start`/`build`/`test` add themselves, with `customElements`, `strictEvents`, `security`, `styles`, `ssr` and `libraries` read from `xaendar.json`. `styles` (paths relative to the project) are the stylesheets every component of the project adopts before its own (resets, fonts): never the components of a library, and `styles` in `libs` is an error (a library shares its styles through the `styleUrl` of its components, or Sass `@use`). `strictEvents` (default `true`) makes the type check warn about the events the elements of a template do not declare (`$event` is then an `Event`); `false` turns the warning off, in the editor too. `security.rejectUnsafeBindings` (default `true`) makes an expression bound to an `on*` attribute or to `srcdoc`, to the restrictions of an `<iframe>` (`sandbox`, `allow`…), to the `attributeName` of an SVG animation (or its values when it animates `href`), to the `http-equiv` of a `<meta>` or the `content` of its refresh a type-check error (static values and inputs allowed); `security.urls` (default `'remove'`) checks the URLs bound to `href`, `src`, `srcset`, `ping`, `action`, `formaction`, `xlink:href`… on the client and on the server: `'warn'` writes a `javascript:`/`vbscript:`/non-media `data:` URL with a warning, `'remove'` leaves it out (warning in development), `'off'` writes it silently; `security.resourceUrls` (default `'remove'`) checks the same way an absolute URL loading a resource (`<iframe src>`, `<embed src>`, `<object data>`, `<link href>`, `<base href>`) whose origin is not in `security.trustedOrigins` (as `URL.origin` writes them; a URL starting with `//` is read as `https:` whatever the page, so an `http:` origin passes only for URLs writing `http://`). `security` is the project's alone, for every component it renders, the ones of its libraries included: a library declares none, its templates are type-checked with the defaults, and the compiler only flags the attributes holding URLs. The plugin defines `__XAENDAR_SECURITY__`, the project's options, which the runtime applies to those URLs and to `@HostAttribute`. A project running Vite directly lists it after the decorators transform:

```ts
// vite.config.ts
import babel from '@rolldown/plugin-babel';
import { xaendarPlugin } from '@xaendar/build-tools';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    babel({ presets: [{ preset: () => ({ plugins: [['@babel/plugin-proposal-decorators', { version: '2023-11' }]] }), rolldown: { filter: { code: '@' } } }] }),
    xaendarPlugin({ customElements: ['sl-*'] })
  ]
});
```

It compiles the `*.xd.component.ts` files (template, stylesheet, selector), type-checks the templates with the `tsconfig.json` of the folder Vite is started from, and in a build type-checks the whole project at the end.

`ssr: { entry }` renders the pages on the server. The modules evaluated by the server environments of Vite register templates compiled into HTML (no type check there); the dev server renders every page with the `render(url)` exported by `entry` (absolute, or relative to the root of Vite) in place of `<!--xd-ssr-->` in `index.html`, `url` being the path of the request with its query string, starting with a single slash (`toSameOriginPath` of `@xaendar/common`), and sets the Vite application type to `custom`. The build of the server is `vite build --ssr <entry>`. The CLI passes the `ssr` of `xaendar.json`, its entry resolved against the project.

`libraries: [{ name, root, entry?, ssr?, customElements?, strictEvents? }]` are the libraries of the workspace the project imports from its sources: the name of the package leads to `entry` (default `src/public-api.ts`, relative to `root`) and `name/<path>` to the files beside it, as the `paths` of `tsconfig.json` do for TypeScript; the files under `root` are compiled with the `ssr` (default `false`) and the `customElements` of the library. The CLI passes the `libs` of `xaendar.json`.

### buildLibrary (function)

```ts
buildLibrary({ name: string; root: string; entry?: string; outDir: string; ssr?: boolean; customElements?: readonly string[]; strictEvents?: boolean; plugins?: readonly PluginOption[]; xaendarVersion: string; dependencies?: Record<string, string> }): Promise<void>
```

What `xd build` runs for each library of a workspace: it compiles the library ahead of time into `outDir` (emptied first: it must be inside the working directory and hold neither the library nor the working directory), a package ready for `npm publish`. It writes an ES module for the entry (`public-api.js`) and one for each module declaring a component or a directive, the shared code in `chunks/`, not minified, with `@xaendar/*` and the dependencies of the library (optional ones too) left as imports; the declarations, emitted by TypeScript with the `tsconfig.json` of `root`, their paths relative with `.js`; `xaendar-manifest.json` (the components and directives, their selectors, inputs and events); the `package.json` (`exports` of the entry and of each module the entry exports, `sideEffects`, `@xaendar/core` `^xaendarVersion` as a peer dependency, or exactly `xaendarVersion` when the library's `package.json` declares that very version, and every other `@xaendar/*` package its code or declarations import that its `package.json` does not declare); `xaendar-elements.d.ts` (the tags in `HTMLElementTagNameMap`, referenced by the entry's declarations; a generic component typed with `any` for its type parameters up to the first one with a default, as in JSX and Vue) and, exported as `./jsx` and `./vue`, `xaendar-jsx.d.ts` (React 19 intrinsic elements: input props, `on` + exact event name) and `xaendar-vue.d.ts` (Vue `GlobalComponents`: input props, `@name` for lowercase event names only), none without components; the README and the license. With `ssr: true`, it also writes the code of the server into `server/` (the condition `xaendar-server` of `exports`), with `@xaendar/ssr` as an optional peer dependency. `plugins` run before the Xaendar plugin (the Babel transform of the decorators). A library has no `security`: its templates are type-checked with the defaults, and the URLs they bind are checked at runtime with the `security` of the application using it. `dependencies` maps the libraries of the workspace it depends on to the folders of their builds, written before: it reads them from their declarations and manifests, as an application does, and imports them by name; their selectors, and the ones of the compiled libraries of its `package.json`, are rejected for its own components and directives. Builds started together run one after the other, in the order of the calls: the compiler keeps its registries for the process, which each build clears. It fails before writing on a `package.json` whose `name` is not `name`, a stylesheet a module imports (`import './theme.css'`: the package would hold it unloaded; `?inline` and `?url` are allowed), a component or a directive outside the folder of `entry`, a selector declared twice, or the type of an input or of an event reading a name its module does not export.
