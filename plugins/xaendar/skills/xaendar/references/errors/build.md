# Build and CLI errors

Messages of `xd build`/`start`/`test`, the Vite plugin and the `xd` commands.

## Build

### `first and second are both the scope "legacy": a template names each scope once, before its tags and its selectors`

- **Cause:** A template imports two scopes created with the same name.
- **Fix:** Import one of them, or give the scopes different names.

### `Selector "acme-button" is defined by both @acme/ui-v2 and @acme/ui-v1: @acme/ui-v2 defines it globally, use the one of @acme/ui-v1 through a scope (createScope)`

- **Cause:** A warning: two compiled libraries declare the same selector; the first one keeps it.
- **Fix:** Use the other one through a scope (createScope) and <legacy:acme-button> in the templates.

### `legacy:acme-button names a scope the template does not import, or one not holding it: import the scope created with createScope`

- **Cause:** A tag or a selector names a scope the template does not import.
- **Fix:** @import the scope, or check the name given to createScope.

### `The input "title" of XCard has the name of an attribute every element reflects: title="…" on its element sets the input, so the native attribute is written with attr.title="…" - <path>`

- **Cause:** A warning, not an error (build and editor): an input, or an alias, named id, title, hidden, lang, dir, tabindex, slot, inert, accesskey, autocapitalize, autofocus, draggable, spellcheck, translate, popover, nonce or aria-* (any case, ariaLabel included): the templates binding that name set the input, not the native attribute.
- **Fix:** Rename the input (heading, tip, language…); if the name stays, write the native attribute with attr.title.

### `Invalid custom element name "laberr" in component XCard - <path>`

- **Cause:** A selector that is not a valid custom element name.
- **Fix:** Use lowercase letters and at least one dash.

### `Selector "x-card" of component "A" - <path> is already used by component "B" - <path>. Custom element names must be unique.`

- **Cause:** Two components with the same selector.
- **Fix:** Rename one of them.

### `Selector "exTint" of directive "A" - <path> is already used by directive "B" - <path>. Directive selectors must be unique.`

- **Cause:** Two directives with the same selector.
- **Fix:** Rename one of them, ideally with a prefix.

### `Could not find template at <path>`

- **Cause:** A templateUrl pointing to a missing file.
- **Fix:** Fix the path, relative to the file of the component.

### `Could not find style at <path>`

- **Cause:** A styleUrl pointing to a missing file, or a style file deleted while the dev server runs: its component would lose its styles.
- **Fix:** Fix the path, relative to the file of the component, or create the file again: its components compile again.

### `<button> accepts no shadow root: CopyButton, extending it, renders no template and has no stylesheet, its content being the one its tag holds. Remove templateUrl - <path>`

- **Cause:** A customized built-in element declaring `templateUrl` or `styleUrl` on a tag that accepts no shadow root (`button`, `input`, `a`, `li`, `tr`…); a `styleUrl` without `templateUrl` on one that does is reported too (`The styleUrl option of XPanel styles its template, which it does not declare`).
- **Fix:** Remove the options: the component works on the native element through inputs, events, host bindings and host directives. To render a template, extend a tag accepting a shadow root (`div`, `span`, `section`…) or write an autonomous component.

### `CopyButton extends <button>, whose class is HTMLButtonElement, but its class extends customElementOf(HTMLInputElement): extend customElementOf(HTMLButtonElement) - <path>`

- **Cause:** The class of a customized built-in element does not extend the class of the tag its `extends` names (the browser would throw `Illegal constructor`); a class extending `customElementOf(…)` without `extends` gives `CopyButton extends customElementOf(HTMLButtonElement): declare the tag of the native element it extends with the extends option of @WebComponent`. An `extends` naming no native tag gives `The extends option of CopyButton names <buton>, which is not a native HTML element`.
- **Fix:** Extend `customElementOf` of the class of the tag (`CustomElement` for a tag whose class is `HTMLElement`), and declare `extends`.

### `The templateUrl option of XCard must be a string literal - <path>`

- **Cause:** A selector, templateUrl or styleUrl given as a constant or a computed value, or a required option missing: the plugin reads them from the source code (a template literal without substitutions, as const and satisfies are read).
- **Fix:** Write the value as a string literal in the decorator.

### `The ssr option of XCard must be an object literal, its options written one by one - <path>`

- **Cause:** The ssr option given as a variable, or with a spread: the plugin has to read it from the source code, to know whether the component renders only in the browser.
- **Fix:** Write ssr as an object literal in the decorator.

### `The ssr.render option of XCard must be the literal false - <path>`

- **Cause:** ssr.render given as true, as a variable or as a shorthand property.
- **Fix:** Write render: false, or remove the option.

### `The ssr.hydrate option of XCard must be a string literal next to ssr.render - <path>`

- **Cause:** A hydrate next to render: false given as a variable: the server writes it without the class of the component.
- **Fix:** Write the trigger as a string literal.

### `The options of @WebComponent in XCard must be an object literal - <path>`

- **Cause:** The options of the decorator passed as a variable, or not passed at all.
- **Fix:** Write the options as an object literal in the decorator.

### `The options of @WebComponent in XCard must be written one by one: the compiler reads them from the source, never through a spread or a computed name - <path>`

- **Cause:** Options of @WebComponent written with a spread (...shared) or a computed name ([key]): the plugin reads them from the source code, and would leave them out. The same holds for the options of @Property and @Model.
- **Fix:** Write each option in the decorator.

### `The alias option of @Property of XCard.size must be a string literal - <path>`

- **Cause:** The alias of an input given as a constant or a computed value: the plugin reads it from the source code, and would bind the input by the name of its property.
- **Fix:** Write the alias as a string literal.

### `XCard has two inputs a template binds as size, label and size: give one of them another alias - <path>`

- **Cause:** Two inputs of the component, its own or inherited, bound by the same name: an input aliased as the property of another one (`@Property('', { alias: 'size' }) accessor label` next to `accessor size`), or two inputs with the same alias. A binding could set either.
- **Fix:** Give one of them another alias, or remove it.

### `The compiler cannot read Openable(CustomElement), a base class of XCard: the inputs and the events it declares are unknown to the templates, and so are its members named like a global (close, open). Declare them in XCard, in another base class or in a host directive - <path>`

- **Cause:** A warning, not an error: the compiler cannot follow a base class of the component to its source, because a function of a package published without its sources returns it, or because it is one class or another (`flag ? First : Second`). A binding of an input of that class writes an attribute, and a member named like a global calls the one of the browser.
- **Fix:** Extend one class of the project, or the one a function of the project returns, or declare the members in the component or in a host directive.

### `The hostDirectives option of XCard must be an array literal: the compiler reads it from the source - <path>`

- **Cause:** hostDirectives given as a constant or a computed value, or listing a spread, or the exposed properties and events given so: the plugin reads them from the source code, and would expose nothing.
- **Fix:** Write the host directives as an array literal in the decorator, each exposure as a string literal or { name, alias } with string literals.

### `XCard must be declared in a file ending with .xd.component.ts - <path>`

- **Cause:** A class decorated with @WebComponent in a file that does not follow the component convention, so the plugin does not compile it.
- **Fix:** Move the class to a file ending with .xd.component.ts.

### `XCard must be declared with a name at the top level of a file ending with .xd.component.ts: the compiler gives no template to a class declared inside a function, a block or an expression - <path>`

- **Cause:** A class decorated with @WebComponent declared inside a function, in a block, as an expression or with no name (export default class): the plugin compiles only the ones a file declares at its top level, and the elements of the others would throw as they are inserted.
- **Fix:** Declare the class at the top level of the file, with a name. A customized built-in element without a template can stay in a function.

### `Unsupported stylesheet extension ".styl" for <path>.`

- **Cause:** A styleUrl that is not a .css, .scss, .sass or .less file, such as a Stylus stylesheet.
- **Fix:** Use CSS, Sass or Less.

### `` Preprocessor dependency "sass-embedded" not found. Did you install it? Try `npm install -D sass-embedded`. ``

- **Cause:** A .scss or .sass stylesheet in a project that has neither the sass-embedded nor the sass package; the same holds for a .less stylesheet without the less package.
- **Fix:** Install one of the two, with npm i -D sass-embedded or npm i -D sass; for Less, npm i -D less.

### `Failed to compile style - <path>`

- **Cause:** A stylesheet the plugin could not compile: the next line gives the reason, such as an error of Sass or Less, a missing package or an unsupported extension.
- **Fix:** Fix what the next line reports, in the stylesheet at the given path or in a file it imports.

### `Could not find the static block applying the decorators of class "MyAppRootComponent" in the transpiled output. Make sure @rolldown/plugin-babel with @babel/plugin-proposal-decorators runs before xaendarPlugin() in your Vite config.`

- **Cause:** The decorators were not compiled before the Xaendar plugin ran.
- **Fix:** Put the Babel plugin before xaendarPlugin().

### `Failed to compile component - <path>`

- **Cause:** In a build, a component or a template that cannot be compiled, or several (Failed to compile components): their errors are printed before this message.
- **Fix:** Fix the errors printed before it.

### `Error: Unable to resolve module path "./nope" for "Nope".`

- **Cause:** An @import whose path does not resolve: a relative path leading to no file or folder, a package that is not installed, or an alias that tsconfig.json does not declare.
- **Fix:** Fix the path, install the package, or declare the alias in the paths of tsconfig.json.

### `Error: <path> does not export render(url): export the function rendering a page on the server`

- **Cause:** The dev server rendering a page with an entry of the server that does not export render: the export removed or renamed.
- **Fix:** Export from the entry the function render(url), which returns the HTML of the page of a URL.

### `The library <path>/libraries/ui is named @acme/ui, but its package.json names the package @acme/components: the applications install it by the name of its package.json, which its manifest records. Give the library in libs of xaendar.json and its package.json the same name`

- **Cause:** xd build of a library whose key in `libs` of xaendar.json differs from the `name` of its package.json, or whose package.json has no `name` (`names no package`): the manifest would record one name and the package another, and every application would reject the package.
- **Fix:** Give the library the same name in `libs` and in its package.json.

### `The outDir <path>/src of the library <path>/libraries/ui holds files no build of the library wrote: the build empties it first. Choose a folder of its own, such as dist/<library>, or delete this one if nothing in it is needed`

- **Cause:** `xd build`, or `buildLibrary`, with the `outDir` of a library that is neither missing nor empty, and whose `package.json` does not name the library: a folder of sources, the build of the application, or the package of another library ("holds the package @acme/forms"). The build empties the folder, so it stops before writing anything.
- **Fix:** Give the library a folder of its own, `dist/<folder>` by default. Delete the folder by hand when nothing in it is needed, as after the library is renamed.

### `@acme/ui uses the components or the directives of @acme/kit, which its package.json does not declare: its package would hold a copy of them, which an application using @acme/kit too would define twice. Add @acme/kit to the peerDependencies or to the dependencies of @acme/ui`

- **Cause:** `xd build`, or `buildLibrary`, on a library importing a component or a directive of another library, installed or of the same workspace, which its `package.json` does not declare, or lists in `devDependencies` alone. In an application using both, the first definition of an element wins: updating `@acme/kit` could change nothing. Nothing is written.
- **Fix:** Add the other library to the `peerDependencies` of the `package.json` of the library, so that the application chooses its version, or to its `dependencies`.

### `The package of @acme/ui holds a copy of the code of clsx, which its package.json does not declare: an application using it too loads it twice. Add it to the dependencies or to the peerDependencies of @acme/ui, unless the copy is meant`

- **Cause:** A warning of `xd build`, or `buildLibrary`, on a library whose modules import a package its `package.json` does not declare in `dependencies`, `peerDependencies` or `optionalDependencies`: one listed in `devDependencies`, or in the `package.json` of the workspace alone. The build puts its code into the package of the library.
- **Fix:** Add the package to the `dependencies` of the library, or to its `peerDependencies` when the application chooses its version. Leave it as it is to publish the copy on purpose.

### `⚠  The types of @acme/ui import clsx, which its package.json does not declare: TypeScript may not find it in an application installing the library. Add it to the dependencies or to the peerDependencies of @acme/ui`

- **Cause:** A warning of `xd build`, or `buildLibrary`, on a library whose declarations (`.d.ts`) import a package, or name it in a `/// <reference types>`, that its `package.json` does not declare in `dependencies`, `peerDependencies` or `optionalDependencies`. An `import type` leaves no code, so nothing else shows it: an application that has not installed the package reads `any`, or an error of TypeScript. The modules of Node need `@types/node`. The package is built all the same.
- **Fix:** Add the package to the `dependencies` of the library, or to its `peerDependencies` when the application chooses its version. When its types are published apart, their package is enough: `@types/react` for `react`.

### `⚠  The package of @acme/ui depends on tslib@catalog:, which npm publish leaves as written: nobody could install the package. Write a version in the package.json of the library, or publish a catalog: one with pnpm from the root of the workspace`

- **Cause:** A warning of `xd build`, or `buildLibrary`, on a library whose `dependencies`, `peerDependencies` or `optionalDependencies` hold a range only its workspace reads: a `catalog:` one, whose version is in a file of the package manager, a folder (`file:../kit`), or a `workspace:` one leading to a package that is not installed or has no version. The other `workspace:` ranges are written as versions. The package is built all the same.
- **Fix:** Write a range such as `^2.6.0` in the `package.json` of the library. To keep a `catalog:` one, publish the folder with `pnpm publish dist/ui` launched from the root of the workspace, which writes the version itself.

### `<path>/src/theme.css is imported by a module of @acme/ui: its package would hold the stylesheet without any module loading it. A library shares its styles through the styleUrl of its components`

- **Cause:** xd build of a library one of whose modules imports a stylesheet (`import './theme.css'`, a CSS module, Sass or Less): the package would hold it as a file no module loads and `exports` does not name, so the applications would never get it. A stylesheet imported with a query (`?inline`, `?url`) is a value of the module and is allowed.
- **Fix:** Move the styles into the `styleUrl` of the components (shared rules with Sass `@use`), or leave the document styles to the application.

### `The entry <path>/src/public-api of @acme/ui is not a file of the program of its tsconfig.json: write its path with its extension, such as src/public-api.ts, and include it.`

- **Cause:** xd build of a library whose `entry` in `libs` of xaendar.json is written without its extension, or names a file its tsconfig.json leaves out: the package would export nothing.
- **Fix:** Write the path of the entry with its extension, and include the file in tsconfig.json.

### `<path>/other/card.xd.component.ts declares a component or a directive outside of <path>/src, the folder of the entry of @acme/ui.`

- **Cause:** xd build of a library whose program holds a component or a directive outside the folder of its entry: the package keeps the paths of the modules relative to that folder.
- **Fix:** Move the file under the folder of the entry (src/ by default).

### `<path>/src/server/card.xd.component.ts declares a component or a directive in <path>/src/server, the folder of the package holding the build for the server of @acme/ui, which renders on the server: move it to another folder.`

- **Cause:** xd build of a library with `ssr` whose folder `server`, under the folder of its entry, holds a component or a directive: the build for the server goes into the folder `server` of the package, emptied first, which would lose the module of the browser.
- **Fix:** Move the file to another folder.

### `The secondary entry "testing" of @acme/ui is not a path of the exports of its package: write it as ./<path>, without a last / nor *, such as ./testing.`

- **Cause:** A key of the `entries` of a library in `libs` of xaendar.json (or of `buildLibrary`) that does not start with `./`, ends with `/` or holds a `*`: the paths of the `exports` of a package start with `./`, and patterns are not supported.
- **Fix:** Write the key as `./testing`.

### `<path>/src/server/render.ts, which @acme/ui exports render from, is in <path>/src/server, the folder of the package holding the build for the server of the library, which renders on the server: move it to another folder.`

- **Cause:** xd build of a library with `ssr` whose entry, or a secondary one, exports a function, a constant or a class from a module in the folder `server` beside the entry: each such module is a file of the package, and the build for the server empties that folder.
- **Fix:** Move the module to another folder (`src/rendering/render.ts`).

### `The secondary entry ./jsx of @acme/ui takes the path of the exports its package gives to a file the build writes: choose another path.`

- **Cause:** xd build of a library one of whose `entries` takes `./elements`, `./jsx`, `./vue`, `./package.json` or `./xaendar-manifest.json` (a file the build writes), or the path of the module of a component or of a directive (`./card/card.xd.component`, `the module of a component or of a directive`).
- **Fix:** Give the secondary entry another path (`./testing`).

### `<path>/src/elements.ts declares a component or a directive and takes the path ./elements of the exports the package of @acme/ui gives to a file the build writes: rename it.`

- **Cause:** xd build of a library whose component or directive is in `elements.ts`, `jsx.ts` or `vue.ts` (`angular.ts` with its wrappers) in the folder of the entry: the package exports the module of each component by its path, and gives `./elements`, `./jsx` and `./vue` to files of its own.
- **Fix:** Rename the file (`card.xd.component.ts`), or move it to a folder.

### `The module <path>/src/testing/index.ts of the secondary entry ./testing of @acme/ui is missing or is not a file of the program of its tsconfig.json: write its path with its extension, relative to the folder of the library, such as src/testing/index.ts, and include it.`

- **Cause:** xd build of a library whose secondary entry names a file that does not exist (a path without its extension, or relative to the workspace instead of the library) or that its tsconfig.json leaves out.
- **Fix:** Write the path of the module with its extension, relative to the folder of the library, and include it in tsconfig.json.

### `The module <path>/testing/index.ts of the secondary entry ./testing of @acme/ui is outside of <path>/src, the folder of the entry, which the package keeps the paths of the modules relative to: move it there.`

- **Cause:** xd build of a library whose secondary entry is a module outside the folder of its entry (`src/` by default), or, with `ssr`, in its folder `server` (`is in <path>/src/server, the folder of the package holding the build for the server`), which the build for the server empties.
- **Fix:** Move the module under the folder of the entry, outside its folder `server`.

### `The selector "ui-card" of TileComponent is declared twice in @acme/ui.`

- **Cause:** xd build of a library with two components, or two directives, with the same selector.
- **Fix:** Rename one of them.

### `card/card.xd.component#CardComponent: the type of one of its bindings reads Size from <path>/src/card/size, which a module of the library must export for the applications to read it.`

- **Cause:** xd build of a library with an input or an event whose type uses a name its module does not export (a type alias declared without export), or a file outside the library: the applications read the types from the declarations of the package.
- **Fix:** Export the type from its module.

### `@acme/ui 1.0.0 was compiled by Xaendar 1.5.2, whose compiled templates this version does not run: install a version of @acme/ui built with this version of Xaendar, or build it again with xd build.`

- **Cause:** A library built by an earlier version of Xaendar: its compiled templates call functions of @xaendar/core that have changed since.
- **Fix:** Install a version of the library built with the version of Xaendar of the project, or build it again with xd build when it is yours.

### ``The packages of Xaendar must all have the same version: the compiler is 1.6.0, the project has @xaendar/router 1.6.1. Update them together with `npx @xaendar/cli@latest update```

- **Cause:** One package of Xaendar was updated alone, by hand or by Dependabot or Renovate.
- **Fix:** npx @xaendar/cli@latest update sets them all to the same version; group @xaendar/* in Dependabot and Renovate.

### `@xaendar/core/signals, which <path> imports, does not exist: import signal, computed, effect and the other functions and types of the signals from @xaendar/reactivity (xd add reactivity), and the types of the inputs, models and queries (InputSignal, ModelSignal, QuerySignal) from @xaendar/core`

- **Cause:** The file was written for a version of Xaendar whose signals were in @xaendar/core.
- **Fix:** Add @xaendar/reactivity and import the signals from it; InputSignal, ModelSignal and QuerySignal from @xaendar/core.

### `The manifest of @acme/ui 1.0.0 has the format 3, which this version of Xaendar does not read: update the Xaendar packages of the project.`

- **Cause:** A library built by a later version of Xaendar, whose manifest and compiled templates have a format this version does not know.
- **Fix:** Update the Xaendar packages of the project, @xaendar/cli included.

### `@acme/ui 1.0.0 was compiled by Xaendar 1.5.0, and needs @xaendar/core 1.5.0 or a later 1.x version: the project has 1.2.0.`

- **Cause:** A library compiled by a version of Xaendar later than the @xaendar/core of the project, or by another major version: its compiled code calls the internal helpers of that version.
- **Fix:** Update @xaendar/core (and the other Xaendar packages) to that version or a later one of the same major version, or install a version of the library compiled for the major version of the project.

### `Cannot read the manifest of @acme/ui, <path>/xaendar-manifest.json: SyntaxError: …`

- **Cause:** The xaendar-manifest.json of a library is missing or damaged.
- **Fix:** Install the package again.

### `The manifest of @acme/ui, <path>/xaendar-manifest.json, is not one Xaendar writes: card/card.xd.component#Card has the input x'+y+'. Build the library again with xd build.`

- **Cause:** A xaendar-manifest.json edited by hand or written by another tool: a class name or an input property that is not a JavaScript name, a selector, input or event holding a character no template name holds, a module or declaration file outside the package, a manifest naming another package, an export without declaration, or a manifest damaged otherwise: not an object, a field missing or of another type (a list that is not one, a name that is not a string). The compiled code writes these names as they are, so a manifest holding them could write code into the application.
- **Fix:** Build the library again with xd build; if it comes from a package of someone else, do not use that version.

### `Error: The manifest of @acme/ui, ../ui/xaendar-manifest.json, is not a file of the package: write xaendar.manifest of its package.json as a path inside it, e.g. ./xaendar-manifest.json`

- **Cause:** The xaendar.manifest of the package.json of a library points outside the package, or is not a ./ path.
- **Fix:** Point it at ./xaendar-manifest.json, as xd build writes it.

### `Error: Cannot find the compiler extension ./tools/audit.js (compilerExtensions of xaendar.json), <path>/tools/audit.js: write the path of its module relative to the folder of xaendar.json, e.g. "./tools/compiler-extension.js"`

- **Cause:** A path starting with `.` in `compilerExtensions` of xaendar.json that leads to no file (the module is not built yet, or the path is relative to another folder). The failure stops `xd start`, `build`, `test`, `preview` and `prerender` (the plugin loads the extensions when it starts), printed as an error with its stack.
- **Fix:** Write the path of the built JavaScript module from the folder of xaendar.json, and build it before the command.

### `@acme/shout provides a compiler extension that is not loaded, since an extension runs code while the project is built: list it in compilerExtensions of xaendar.json if the templates of the project need it, "compilerExtensions": ["@acme/shout"]`

- **Cause:** A dependency declares `xaendar.compilerExtension` in its package.json and the project does not list it: a warning, its code did not run. Only the packages of Xaendar are loaded without listing.
- **Fix:** List it when the templates use what it adds. A package that has no reason to extend the compiler may be compromised: look at the version installed before anything else.

### `Error: Cannot find the compiler extension @acme/shout (compilerExtensions of xaendar.json): install the package, and declare its module in its package.json as "xaendar": { "compilerExtension": "./compiler.js" } (or list the path of a file, e.g. "./tools/compiler-extension.js")`

- **Cause:** A package name in `compilerExtensions` that is not installed (from the folder of xaendar.json), or whose package.json has no `xaendar.compilerExtension`.
- **Fix:** Install the package, or declare its module in its package.json (`"xaendar": { "compilerExtension": "./dist/compiler.js" }`), or list a file instead.

### `Error: The compiler extension of @acme/shout, ../compiler.js, is not a file of the package: write xaendar.compilerExtension of its package.json as a path inside it, e.g. ./compiler.js`

- **Cause:** The `xaendar.compilerExtension` of the package.json of a package listed in `compilerExtensions` (one not listed only gives the warning telling so) is not a `./` path inside the package: it leads out of it, or is absolute.
- **Fix:** Write it as a path of a file of the package, `./dist/compiler.js`. If the package is someone else's, report it, or list a file of the project in `compilerExtensions`.

### `Error: Cannot find the compiler extension of @acme/shout, <path>/node_modules/@acme/shout/dist/compiler.js: build the package, or write xaendar.compilerExtension of its package.json as the path of its module`

- **Cause:** The file `xaendar.compilerExtension` names does not exist: the package was not built before it is used (a workspace package), or the path is wrong.
- **Fix:** Build the package, or fix the path.

### `Error: The compiler extension "@acme/shout" is provided twice, by ./tools/shout.js (compilerExtensions of xaendar.json), <path>, and by @acme/shout (compilerExtensions of xaendar.json), <path>: list or install it once`

- **Cause:** Two modules export an extension with the same name: a file and a package listed in xaendar.json, two packages, or one listed and the one of a package of Xaendar, which reads `(dependency)`.
- **Fix:** Remove one of them: list the extension once.

### `Error: Cannot load the compiler extension of @acme/shout (compilerExtensions of xaendar.json), <path>: Extension "@acme/shout" is written for the API 2 of the compiler, which provides the API 1: update the extension, or the compiler`

- **Cause:** The extension declares an `apiVersion` other than the `EXTENSION_API_VERSION` of the compiler installed (`defineExtension` throws as the module is imported). The prefix `Cannot load the compiler extension of …` wraps any error the module throws, or fails to import (a missing dependency of the extension, a syntax error).
- **Fix:** Update the extension or the compiler so that they share the version of the API; for another error, fix what the message after the colon says.

### `Error: The compiler extension of @acme/shout (compilerExtensions of xaendar.json), <path>, exports none: export default defineExtension({ name: '@acme/fake', apiVersion: EXTENSION_API_VERSION, … }), or an array of them`

- **Cause:** The module the package declares has no default export (nor an `extensions` export): the path points to another file, or the export is named.
- **Fix:** Default-export what `defineExtension` returns, or an array of them.

### `Error: The compiler extension of @acme/shout (compilerExtensions of xaendar.json), <path>, is not valid: Extension "@acme/shout" registers the node "shout" without a type-check: add typeCheck.shout`

- **Cause:** The registry of an extension is rejected: `…is not valid: <reason>` names the one extension. The reasons: a node without a parser (`without a parser: declare a block of this kind in lexer.blocks, or add parser.<kind>`), a type-check (`add typeCheck.<kind>`) or a generator for the browser (`add clientGenerator.<kind>`); a keyword that is not lower case letters or that the compiler uses (`@if`, `@for`, `@else`…: name it `@myif`); an attribute name that is not lower case letters, digits and `-` or that the compiler uses (`class`, `style`, `part`, `attr`, `is`); a block reading a lexer state it does not declare (`add it to lexer.states`); a state named with a colon; `runtimeImports` without a module; an object that is no extension (no `name` or `apiVersion`).
- **Fix:** Do what the message says. Every kind of node needs a parser (a declared block, or `parser.<kind>`), `typeCheck.<kind>`, `clientGenerator.<kind>` and `serverGenerator.<kind>`.

### `Error: The compiler extension of @acme/icons (compilerExtensions of xaendar.json), <path>, is not valid: Extension "@acme/icons" describes a directive without the module and the name of its class, which tell it from another one with the same selector: write directives: [{ module: '@acme/links', name: 'LinkDirective', check(argument, context) { … } }]`

- **Cause:** An entry of `directives` lacks `module` or `name`. Told the same way: `directives` that is not a list, an entry with neither `check` nor `editor` (`with nothing`), a `check` that is not a function, a directive described twice.
- **Fix:** One entry per directive: the package the templates import it from, the name of its class, and a `check`, an `editor` or both.

### `Error: The compiler extension of @acme/icons (compilerExtensions of xaendar.json), <path>, is not valid: Extension "@acme/icons" gives a module check that is not a function: write checkModule(module, context) { context.report({ message, span, severity: 'error' }); }`

- **Cause:** `checkModule` is not a function, or `checkModuleImports` is given without it. `gives checkModuleImports that is not a list of modules` is the list itself being wrong.
- **Fix:** Write the function; list in `checkModuleImports` the modules a script imports to be checked, or leave it out.

### `Error: The signals of @acme/store, xaendar.signals of its package.json, are not an object: write the names the module exports, e.g. { "functions": ["store"], "types": ["Store"] }`

- **Cause:** A dependency declares `xaendar.signals` with another shape: a list, `functions` or `types` not a list of names (`have "functions" that is not a list of names`), no name (`name nothing`). `signalModules` of an extension is checked alike (`declares signals of no module` when `module` is missing).
- **Fix:** `"signals": { "functions": ["store"], "types": ["Store"] }`, the names of the exports of the main entry.

### `The compiler extension "@acme/icons" failed while checking the module: <message>`

- **Cause:** The `checkModule` of an extension threw on a script; a `check` of `directives` says `failed while checking the arguments of a directive`. A mistake of the extension: the build fails, the editor logs it and goes on without.
- **Fix:** Update or report the extension; one the project writes tells a problem with `context.report()`, never a throw.

### `Error: The compiler extensions of the project cannot be used together: Extension "@acme/other" declares the keyword @shout, which the extension "@acme/shout" declares already: a keyword belongs to one extension`

- **Cause:** Each extension is valid alone, but two of the project clash: the same keyword (`declares the keyword @shout, which … declares already`) or the same reserved attribute (`reserves the attribute "audit", which the extension … reserves already: an attribute belongs to one extension`).
- **Fix:** Remove one of the extensions, or rename the keyword or the attribute of the one the project writes.

### `Error: Extension "@acme/shout" registers the node "shout" without a generator for the server: add serverGenerator.shout, or the template cannot be rendered on the server`

- **Cause:** A project rendering on the server (`ssr`) compiles a template for the server with an extension whose node kind has a client generator and no server one: the registry checks the server stage only when the server generator is built.
- **Fix:** Add `serverGenerator.<kind>`, keeping the names and the scopes of the functions the browser's generator writes.

### `Selector "ui-card" of component "CardComponent" - <path> is already used by a component of @acme/ui. Custom element names must be unique.`

- **Cause:** A component of the project declares a selector that a compiled library it depends on defines, also one the library uses without exporting it. With xd build of a library, the compiled libraries are the ones its package.json depends on and the builds of the libraries of the workspace it depends on. A directive gets the same message, ending with Directive selectors must be unique.
- **Fix:** Rename the selector, ideally with a prefix of the project.

### `The i18n option of the plugin needs the package @xaendar/i18n, whose compiler extension writes the translations: add it to the project with the version of the other packages of Xaendar, xd add i18n`

- **Cause:** The `i18n` option of `xaendarPlugin()` (`{ locale, catalog, missing }`) in a project that does not load the compiler extension of `@xaendar/i18n` (it is not in the dependencies of its `package.json`). The same check on the options of another extension reads `The options of the compiler extension "@acme/ext" are given and the project loads none of that name: install its package and list it in compilerExtensions of xaendar.json`.
- **Fix:** Add `@xaendar/i18n` with `xd add i18n` (or install the package of the extension), or remove the option.

### `Error: Extension "@acme/shout" gives a module transform that is not a function: write transformModule(module, context) { return undefined; }`

- **Cause:** A compiler extension whose `transformModule` is not a function (the registry checks it when the project loads its extensions, as it does `transform`).
- **Fix:** Write `transformModule(module, context) { … }` returning `{ code, map? }`, or `undefined` for a module it leaves alone.

### `<file>.ts [Ln 3, Col 14] - msg marks the text of a template literal, as a tag: write msg`Hello, ${name}!` or msg({ id: 'greeting' })`Hello, ${name}!`, never call it with a string nor use it as a value`

- **Cause:** With `@xaendar/i18n` installed and the `i18n` option of the plugin given, a module imports `msg` from `@xaendar/i18n` and uses it as a function of a string (`msg('Hello')`), as a value (`const t = msg`) or with no text. The build reads the messages of the code without running it, so each `msg` is a tag of a template literal, or the call `msg({ … })` of one.
- **Fix:** Write the text as a template literal: `` msg`Hello, ${name}!` ``.

### `<file>.ts [Ln 3, Col 14] - A msg has no text to translate: write the words of the message in its template literal, e.g. msg`Hello, ${name}!`; a template literal of an interpolation only is the value itself`

- **Cause:** A `msg` whose template literal has only interpolations, or nothing (`` msg`${count}` ``): there is nothing to translate.
- **Fix:** Write the words of the message around the interpolations, or use the value alone.

### `<file>.ts [Ln 3, Col 14] - A msg is written inside the interpolation of another: its text is part of the message of the outer one. Write the inner message in a variable first: const unit = msg`km`; msg`${unit}``

- **Cause:** A `msg` inside the `${…}` of another `msg`.
- **Fix:** Write the inner message in a variable first, as the error says.

### `<file>.ts [Ln 3, Col 14] - msgPlural is called with the number, the text of each form and the options, and is never used as a value: write msgPlural(count, { one: `${count} file`, other: `${count} files` })`

- **Cause:** A module uses `msgPlural` of `@xaendar/i18n` as a value, or calls it with no forms or with a spread. The build reads the plural without running the code.
- **Fix:** Call it with the number and an object literal: `msgPlural(count, { one: …, other: … }, { id: 'files' })`.

### `<file>.ts [Ln 3, Col 14] - The form other of msgPlural is a text written there, 'like this' or `like ${this}`, not a variable, an expression or a msg (the forms are one message, which msgPlural marks), as in { 0: 'No files', one: `${count} file`, other: `${count} files` }`

- **Cause:** The forms of `msgPlural` are an object literal whose values are texts written in the call. Other errors of the same kind: `The forms of msgPlural are an object literal written in the call`, `The forms of msgPlural are written as name: text, with no spread, shorthand, method or computed name`, `"others" is no form of a plural: a form is for a number (0, 1, 1.5) or for a category`, `The form one of msgPlural is written more than once`, `msgPlural has no form other`, `A msgPlural has no text to translate`.
- **Fix:** Write each text in its form, a string or a template literal, without `msg`, and an `other`.

### `<file>.ts [Ln 3, Col 14] - A msgPlural is written inside another message, and a language may need the whole sentence to change with the number. Write the sentence in each form: msgPlural(count, { one: `Delete ${count} file?`, other: `Delete ${count} files?` })`

- **Cause:** A `msgPlural` inside the `${…}` of a `msg` or of another `msgPlural`.
- **Fix:** Write the whole sentence in each form.

### `<file>.ts [Ln 3, Col 14] - The option id of msg is a text written in the code, 'like this', not a variable or an expression: the build reads it without running the code, as in msg({ id: 'greeting' })`Hello`

- **Cause:** The options of `msg` and `msgPlural` (`id`, `meaning`, `description`) are read without running the code: each is a string literal, in an object literal with no spread, shorthand, method or computed name. Other errors of the same kind: `msg reads no option "x": its options are id, meaning, description`, `The option id of msg is written more than once`, `The option id of msg is an empty text: give it one, or leave it out`, `"a b" is not a valid id of a message: write it with letters, digits and _ . : - only`.
- **Fix:** Write the option as a text in the code.

### `<file>.ts [Ln 3, Col 14] - No translation of the message "greeting" in the catalog of "it": its text stays the one of the code. Add "greeting": "Hello" to it, translated`

- **Cause:** The catalog of the `i18n` option has no translation for a message of the code (a warning by default, an error with `missing: 'error'`; the text of the code stays). The invalid translation of a message of the code is always an error, as for a template: `The translation of the message "greeting" in the catalog of "it" is not valid:` followed by the problems.
- **Fix:** Add the translation to the catalog, with the same placeholders (`{name}`) as the message, or choose another `missing`.

### `` This msg is evaluated once, when its module is loaded: its text stays in the locale of that moment when the locale changes. Evaluate it where the text is read, in a function, a getter or a computed: const title = () => msg`…` ``

- **Cause:** With "mode": "runtime". A warning: a msg or a msgPlural in a constant of a module, or in a static field, keeps the text of the language the module was loaded in. A msg in a field of an instance has the same problem and is not reported.
- **Fix:** Write a function, a getter or a computed evaluating the msg, and read it in the template.

### `Cannot read locale/messages.it.json: The message "greeting" is not valid at column 27: …`

- **Cause:** With "mode": "runtime". A translation of a catalog does not follow the format of the catalogs: a plural not closed, an element written by its tag (<b>) and not by its number (<1>). The build and the dev server stop, since the whole catalog is compiled.
- **Fix:** Correct the text at the column given. xd extract-i18n checks every translation of the catalogs.

### `virtual:xaendar-i18n, which <file> imports, holds the languages of a project speaking them all in one build: write "mode": "runtime" in the i18n section of its xaendar.json`

- **Cause:** A module imports virtual:xaendar-i18n in a project without the i18n section, or whose mode is build: a build in one language has no catalogs to load.
- **Fix:** Set "mode": "runtime" in the section, or remove the import and startI18n(). A project driving Vite itself gives mode: 'runtime' in the i18n option of xaendarPlugin().

### `` The package @xaendar/i18n of the project, <file>, compiles no catalog, which the mode "runtime" of the i18n section of xaendar.json needs: update it with the other packages of Xaendar, `npx @xaendar/cli@latest update` ``

- **Cause:** The version of @xaendar/i18n installed in the project is older than the runtime mode.
- **Fix:** Update @xaendar/i18n with the other packages: npx @xaendar/cli@latest update.

### `The base of the project, "./", is relative: each language is served below its own path, give base of vite.config.ts a path (/) or a URL, or set "url": "none" in the i18n section of xaendar.json`

- **Cause:** With mode: 'runtime' and url: 'prefix', in a project whose vite.config.ts uses xaendarPlugin() directly (xd build says the same in its own words): the paths of the languages, /en/ and /it/, need a base that is a path.
- **Fix:** Set base: '/' (or the path or URL the application is served from), or give every language the same URLs with url: 'none'.

## CLI

### `Tag <Widget> is not a valid custom element name. Custom element names must: …`

- **Cause:** A component name, or a project name followed by -root, that is not a valid custom element name.
- **Fix:** Use lowercase letters and a dash.

### `Tag <font-face> is a reserved tag name and cannot be used as a custom element name.`

- **Cause:** One of the names reserved by the HTML specification.
- **Fix:** Pick another name.

### `✖  Directory "user-card" already exists.`

- **Cause:** xd generate component would overwrite an existing folder.
- **Fix:** Pick another name, or add --force to replace it.

### `✖  Invalid style option: styl. Use one of css, scss, sass, less.`

- **Cause:** A --style option of xd new that is not one of the formats the plugin compiles.
- **Fix:** Pass css, scss, sass or less, or leave --style out to choose the format from a list.

### `✖  Cannot create project: target directory is not empty: <path>`

- **Cause:** xd new, or xd generate library, would write the project into a folder holding files already.
- **Fix:** Pick another name or --path, or empty the folder: an empty folder is used as it is.

### `✖  Cannot create project: <path> is not a directory`

- **Cause:** The path of the project, given by --path and its name, leads through a file, or through a link leading to no folder: <path> is the closest of its parts that exists.
- **Fix:** Fix --path, or rename the file: the missing folders of the path are created with the project.

### `✖  Cannot create project: <path> does not exist`

- **Cause:** No part of the path of the project exists, not even its root: a drive that is not connected.
- **Fix:** Fix --path, or connect the drive.

### `✖  Cannot create project: EACCES: permission denied, mkdir '<path>'`

- **Cause:** The user running the command may not create <path>, a folder of the project, in the closest part of its path that exists; with scandir in place of mkdir, may not list the folder of the project, which the command reads to tell whether it is empty. Only the file system tells it: when the folder is read, before the style is asked, for scandir; when the folders are created, once the style is chosen, for mkdir.
- **Fix:** Create the project in a folder of yours, or change the permissions of the folder the message names.

### `✖  npm install failed. The project is written in <path>: run npm install there.`

- **Cause:** xd new, or xd generate library, wrote the project, then npm could not install its packages, for the reason npm prints above: the registry cannot be reached, a proxy asks for its settings, npm is not installed.
- **Fix:** Solve what npm says, then run npm install in the folder the message names. Running xd again would be refused, as the folder holds the project.

### `✖  Cannot create project: ENOSPC: no space left on device, mkdir '<path>'`

- **Cause:** The file system refused to create a folder of the project, for the reason it gives: no room left, a name too long, a folder taking no new ones.
- **Fix:** Fix what the message names, or pick another --path.

### `✖  ENOENT: no such file or directory, open '<path>'`

- **Cause:** The file system refused what a command asked for, for the reason it gives, naming what it did and where: a file the command reads that is missing (the tsconfig.json of the project for xd add library), a folder the user may not write in (EACCES), a path leading through a file (ENOTDIR) or through a link leading nowhere (EEXIST), a full disk (ENOSPC, on a write, which names no path), the folder the terminal is in removed since it entered it (uv_cwd).
- **Fix:** Fix what the message names: create the missing file, change the permissions of the folder, free some room on the disk, go back to a folder that exists, or give the command another path.

### `✖  Cannot read <path>: Expected double-quoted property name in JSON at position 20 (line 3 column 1)`

- **Cause:** A xaendar.json that is not JSON: a comma after its last field, a comment, a name without quotes. The message of JSON.parse tells where it stops being JSON.
- **Fix:** Fix the file at the line and column the message gives.

### `✖  Invalid ssr.prerender in <path>: expected an array of strings, or true for every route of the table the entry exports.`

- **Cause:** A field of xaendar.json the commands read holds a value of another type: here a route where a list of routes is expected. The message names the field, with its object (ssr.prerender, libs["@acme/ui"].root), and what it holds.
- **Fix:** Give the field a value of its type: "prerender": ["/about"], or true for the route table of the entry.

### `✖  Invalid compilerExtensions in <path>: expected an array of the names of packages or of paths starting with "." that are not empty, as ["@acme/xaendar-forms", "./tools/compiler.js"].`

- **Cause:** The `compilerExtensions` of xaendar.json is not a list of non-empty strings (a string instead of an array, an empty name, a number).
- **Fix:** Write a list of names of packages and of paths starting with a dot: `"compilerExtensions": ["@acme/shout", "./tools/audit.js"]`.

### `✖  Invalid libs["@acme/ui"].entries["./testing"] in <path>: expected src/testing.ts or src/testing/index.ts, where the paths of tsconfig.json lead @acme/ui/testing in the projects of the workspace.`

- **Cause:** A secondary entry of a library in libs of xaendar.json whose module is not <path>.ts or <path>/index.ts in the folder of the entry ("./testing": "src/harnesses/index.ts"), nor, for a path ending in .js, the .ts module TypeScript finds in its place (src/testing.ts for ./testing.js): the paths of tsconfig.json lead @acme/ui/* to that folder (to the build for the libraries depending on it), so the type check, the editor and the @import of the templates would not find it, though the dev server would.
- **Fix:** Move the module to one of the paths the message gives (src/testing/index.ts), or give the entry the path of its module (./harnesses).

### `✖  Missing ssr.entry in <path>: expected the path of a module, without its extension.`

- **Cause:** An object of xaendar.json lacks a field it requires: the entry of ssr, or the root of a library of libs.
- **Fix:** Add the field: "ssr": { "entry": "src/entry-server" }, or remove ssr from a project rendering in the browser only.

### `✖  Invalid generate.components.style in <path>: expected one of "css", "scss", "sass", "less".`

- **Cause:** A command found, in the xaendar.json of the project, a generate.components.style that is not one of the formats the plugin compiles.
- **Fix:** Set it to css, scss, sass or less, or remove it to get CSS.

### `✖  The project does not render on the server: declare "ssr": { "entry": "src/entry-server" } in its xaendar.json.`

- **Cause:** xd prerender in a project whose xaendar.json declares no ssr.
- **Fix:** Declare the entry of the server in the ssr of xaendar.json, as xd new --ssr does.

### `✖  Invalid ssr.entry in <path>: expected the path of a module, without its extension.`

- **Cause:** A command in a project whose xaendar.json writes the entry of ssr with the extension of its file, or leaves it empty.
- **Fix:** Write the path of the module without its extension: "entry": "src/entry-server".

### `✖  src/entry-server does not export render(url): export the function rendering a page on the server.`

- **Cause:** xd prerender with an entry of the server that does not export render: the export removed or renamed.
- **Fix:** Export from the entry the function render(url), which returns the HTML of the page of a URL.

### `✖  src/entry-server does not export routes, which "prerender": true reads: export the route table of the application.`

- **Cause:** xd prerender with "prerender": true in the ssr of xaendar.json, whose entry of the server does not export the route table: the export missing, or not an array.
- **Fix:** Export from the entry the route table of @xaendar/router as routes (export { routes } from './app.routes'), or list the paths to prerender in "prerender".

### `✖  The route /broken answers 503: fix the error of its page.`

- **Cause:** xd prerender rendered a page answering a server error: its route showing an error page for an error that is not notFound(), or the entry setting the status. The pages written before it stay.
- **Fix:** Fix the error of the page, often a preload failing at build time (an API not reachable), then run xd prerender again.

### `✖  The page of the route /broken cannot be written: fix its error, below.`

- **Cause:** xd prerender met an error while it rendered the page of the route or wrote it into index.html: a component throwing, a part of a page streamed failing, structured data JSON cannot hold (a BigInt in the jsonLd of withHead()). The error follows the message. The pages written before it stay.
- **Fix:** Fix the error printed below the message, then run xd prerender again. Leave a page that cannot be rendered at build time to the server: take its path out of ssr.prerender, or give its route prerender: false.

### `✖  The folder of the build of the server, <path>/dist, holds the one of the browser, <path>/dist/client, which its build would empty: give ssr.outDir of xaendar.json a folder of its own.`

- **Cause:** xd build or xd prerender with an ssr.outDir holding the outDir of the Vite configuration ("outDir": "dist" with the browser in dist/client): the build of the server empties its folder, which would remove the build of the browser. Nothing is built.
- **Fix:** Give ssr.outDir a folder of its own, dist/server by default.

### `✖  The folder of the build of the server, <path>/src, holds the sources of the project, <path>/src, which its build would empty: give ssr.outDir of xaendar.json a folder of its own.`

- **Cause:** xd build or xd prerender with an ssr.outDir holding the project, the root of Vite, its public folder, the entry of the server or any other TypeScript file ("outDir": "src"): the build of the server empties its folder, which would delete the sources. Nothing is built.
- **Fix:** Give ssr.outDir a folder of its own, dist/server by default. A folder outside of the project is allowed, and is not emptied.

### `✖  The folder of the build of @acme/ui, <path>/dist, holds the one of charts, <path>/dist/charts, which its build would empty: give each library an outDir of its own in the libs of xaendar.json.`

- **Cause:** `xd build` in a workspace with two libraries whose `outDir` in `libs` is the same folder ("is the one of charts too"), or one inside the other (`"outDir": "dist"` with the others in `dist/<folder>`): the build of a library empties its folder first, which would remove the package of the other. The same with the folder of the application or of its server (`is the one of the application too`), when `xd build` builds it too. Nothing is built, whichever library is asked for.
- **Fix:** Give each library a folder of its own, `dist/<folder>` by default.

### `✖  <path>/index.html holds no <!--xd-ssr-->: write it where the page renders its root component, and keep the comments of the page if it is minified.`

- **Cause:** xd build or xd prerender with a built index.html without the outlet where the server writes the page: it is not in the source, or a plugin of Vite minifying the HTML removed it with the other comments. Every page would be answered or written without its content.
- **Fix:** Write <!--xd-ssr--> in the <body> of index.html, where the root component goes, and have the minifier keep the comments (removeComments: false with html-minifier-terser): the browser reads them to hydrate the pages too.

### `✖  <path>/index.html is missing: the server reads it as the template of its pages.`

- **Cause:** xd build or xd prerender in a project with ssr whose build of the browser writes no index.html, which xd build copies to ssr.outDir as the template of the pages of the generated server.ts. Both builds have run; the server has no template.
- **Fix:** Keep index.html as the HTML entry of the Vite build, at the root of its outDir (dist/client by default).

### `✖  The route /../x leads outside of the build of the browser: write the path of a page of the application.`

- **Cause:** A route of ssr.prerender whose decoded path leads outside of the folder of the build of the browser. No page is written.
- **Fix:** Write the path of a page of the application.

### `✖  The route /users/..%2F holds a segment that is an encoded slash, backslash or NUL, or on Windows a colon: its page would be written into the folder of another route. Leave such values out of the paths to prerender.`

- **Cause:** A route of ssr.prerender, or a value prerenderParams gives a parameter (encoded: ../ becomes ..%2F), whose segment is read as other folders once decoded: its page would replace the one of another route, the home page included. No page is written.
- **Fix:** Leave the values holding a slash, a backslash or, on Windows, a colon out of what prerenderParams returns (an id taken from data), or list the path of the page itself.

### `✖  The route /users/.. holds a dot segment (. or ..): its page would be written as the one of another route. Leave such values out of the paths to prerender.`

- **Cause:** A route of ssr.prerender, or a value prerenderParams gives a parameter, that is a dot segment, written or encoded (.., %2e%2e): the URL resolves it, so /users/.. would be rendered and written as the page of /. No page is written.
- **Fix:** Leave the values . and .. out of what prerenderParams returns (an id taken from data).

### `✖  The routes /search?q=tea and /search?q=mate are written into the same file, <path>: list one of them.`

- **Cause:** Two routes to prerender whose page goes into the same index.html: the same path with two query strings, with and without its last slash, or, on a disk ignoring the case (Windows, macOS), written in two cases (/users/Bob, /users/bob). The second one would replace the first. No page is written.
- **Fix:** List one of them: a static server reads one file per path, whatever the query string.

### `✖  The route /favicon.ico names <path>, which the build of the browser holds: write the path of a page of the application.`

- **Cause:** A route of ssr.prerender naming a file of the build of the browser (/index.html, /favicon.ico), or a folder holding a folder named index.html: its page cannot be written. No page is written.
- **Fix:** Write the path of a page of the application, or remove the route.

### `✖  Invalid library name "Acme UI": use the name of an npm package, lowercase, with an optional scope (@acme/ui).`

- **Cause:** xd generate library or xd add library with a name that is not the one of an npm package.
- **Fix:** Pass a lowercase name, with an optional scope: @acme/ui creates the folder ui.

### `✖  <path>/xaendar.json declares a workspace already: add the library to it with xd add library ui.`

- **Cause:** xd generate library run inside a workspace, which it would nest in it.
- **Fix:** Run xd add library inside the workspace, or xd generate library outside of it.

### `✖  No xaendar.json found: run xd add library inside a project, or create a workspace with xd generate library.`

- **Cause:** xd add library outside of any project.
- **Fix:** Run it inside the project or the workspace, or create one with xd generate library.

### `✖  The workspace has a library "@acme/ui" already, or a folder <path>.`

- **Cause:** xd add library with the name of a library of the libs, or of a folder already in libraries/.
- **Fix:** Pick another name.

### `✖  Cannot add the paths of "@acme/ui" to <path>/tsconfig.json, which cannot be read as plain JSON: add them to its compilerOptions.paths by hand, then run the command again.`

- **Cause:** xd add library with a tsconfig.json holding comments or trailing commas, which the command cannot rewrite without losing them, and lacking the paths of the library: the command writes nothing.
- **Fix:** Add the paths printed after the message to compilerOptions.paths, then run the command again: it adds the library, leaving tsconfig.json as it is.

### `✖  No workspace holds <path>: create one with xd generate library @acme/ui.`

- **Cause:** xd generate component --library outside of any project.
- **Fix:** Run it inside the workspace, or leave --library out.

### `✖  No library "ui" in the libs of <path>/xaendar.json.`

- **Cause:** xd generate component --library or xd build with a name that is neither the name of the package nor the folder of a library of the libs.
- **Fix:** Use the key of the library in libs (@acme/ui) or the name of its folder (ui).

### `✖  "ui" is the folder of several libraries in the libs of <path>/xaendar.json: name one by its package (@acme/ui, @acme/legacy-ui).`

- **Cause:** xd generate component --library or xd build with the name of the folder of several libraries, none of whose packages has that name (a package named like the folder wins over the folders).
- **Fix:** Use the key of the library in libs (@acme/ui).

### `✖  No workspace holds <path>: xd build ui builds a library of a workspace.`

- **Cause:** xd build with the name of a library, or with --libs (`builds the libraries of a workspace`), outside of a workspace.
- **Fix:** Run it inside the workspace, or run xd build alone to build the project.

### `✖  xd build ui --app asks for a library and for the application alone: leave out one of them.`

- **Cause:** xd build with the name of a library and --app, which builds the application of the workspace without its libraries.
- **Fix:** Keep the name to build the library, --app to build the application, or neither to build both.

### `✖  @acme/ui depends on itself, through the libraries of the workspace it depends on: a library is built after the ones it depends on.`

- **Cause:** xd build of libraries of a workspace depending on each other, through the dependencies or the peerDependencies of their package.json: none can be built first.
- **Fix:** Move what they share into a library both depend on.

### `The styleUrl option of X must be a string literal, or an array literal of string literals`

- **Cause:** `styleUrl` given as a constant, a shorthand or another expression: the build reads it from the source code. Also `… lists no stylesheet` (empty array), `… must list string literals`, `… lists ./a.css twice`.
- **Fix:** `styleUrl: './x.css'` or `styleUrl: ['../../styles/base.css', './x.css']`, each path once.

### `The library @acme/ui declares "styles" in xaendar.json: only the project has styles every component adopts.`

- **Cause:** `styles` inside an entry of `libs`.
- **Fix:** Remove it: list the shared stylesheet in the `styleUrl` of the components of the library, or `@use` it in Sass. The project's `styles` never reach the components of a library.

### `✖  Invalid i18n.locales["it"] in <path>: expected a path inside the folder of the project, as "locale/messages.it.json", not "../it.json".`

- **Cause:** The `i18n` section of xaendar.json (`sourceLocale` required, `locales` the catalog of each other language, `source` the catalog of the messages, `missing`) holds something wrong, checked before any command reads the file: a key of `locales` that is not a language tag (`it_IT`), is the source language or is written twice once canonicalised (`pt-br` and `pt-BR`), a catalog that is not a `.json` path inside the folder of the project, two languages with the same first file, a list naming a file twice or the one of `source`, a `missing` that is not `error`, `warning` or `ignore`, or an unknown key (`Invalid i18n.other in <path>: expected one of sourceLocale, locales, source, missing, mode, url.`).
- **Fix:** `"i18n": { "sourceLocale": "en", "locales": { "it": "locale/messages.it.json" } }`: a valid tag, different from `sourceLocale`, and a file of its own for each language, the first of its list when it has one.

### `✖  <path>/xaendar.json has no i18n section: add { "i18n": { "sourceLocale": "en", "locales": { "it": "locale/messages.it.json" } } }.`

- **Cause:** `xd extract-i18n` or `xd import-i18n` in a project whose xaendar.json has no `i18n` section. (`✖  No xaendar.json found: run the command inside a project.` is the same outside of any project.)
- **Fix:** Add the section with the language of the messages and the catalog of each language to translate into.

### `✖  @xaendar/i18n is not installed in this project: the messages are extracted with it. Install it with "xd add i18n".`

- **Cause:** `xd extract-i18n` or `xd import-i18n` in a project that does not depend on `@xaendar/i18n`: the CLI loads the compiler extension of the project (its `@xaendar/i18n/compiler`), it has no copy of its own. `Cannot load @xaendar/i18n, <file>: …` is the module failing to load.
- **Fix:** Install the package, from the folder of the project (or of the workspace), and run the command again.

### `✖  <file> is not a catalog: expected a JSON object of the id of each message and its translation, as { "home.title": "Ciao" }.`

- **Cause:** A catalog of `i18n` (the source one or the one of a language) that is not JSON (`Cannot read <file>: …`), is not an object, or holds a translation that is not a string (`… the translation of "<id>" is not a string`). A catalog that does not exist yet is an empty one.
- **Fix:** Write it as an object of strings, or delete the file so that `xd extract-i18n` writes it again.

### `<file>:<line>: error: The translation of "home.title" is not valid (unknown-placeholder, column 8): …`

- **Cause:** `xd extract-i18n` (or `xd import-i18n`, which then leaves the translation out) found a translation that does not match its message: it writes a placeholder or an element the message does not have, leaves out one the message has, has a syntax error in the format of the catalogs, or a plural or select that does not fit. Always an error, whatever `missing` says. The line is the one of the id in the catalog.
- **Fix:** Correct the translation as the message says (the kinds are the ones of `checkTranslation`: see references/api/i18n.md).

### `<file>: warning: No translation of "home.title": Hello, {user_name}!`

- **Cause:** The catalog of a language has no translation (absent or empty) for a message of the project: a warning, an error with `"missing": "error"` in the `i18n` section, nothing with `"ignore"`. Also `"old" is no longer a message of the project`: a translation of a message the project does not have any more.
- **Fix:** Translate the message; remove the old ones with `xd extract-i18n --clean`.

### `✖  2 errors: nothing was written, since the catalog would miss messages`

- **Cause:** `xd extract-i18n` could not read a template or a module (a template error, a `msg` misused, a marker that is not valid), or two different messages share an id (`The id "home.title" is used by different messages`): printed above as `<file>:<line>: error: …`. Nothing is written, and `--clean` removes nothing, so that no translation is lost.
- **Fix:** Fix what is printed above, or give the messages of the clash different ids.

### `<file>: error: Out of date: run xd extract-i18n to update it`

- **Cause:** `xd extract-i18n --check` (which writes nothing) found the catalog of the source language, an XLIFF file (`run xd extract-i18n --format xliff`) or, with `--clean`, a catalog holding translations of messages the project no longer has, different from what the command would write. Exit code `1`.
- **Fix:** Run the command without `--check`, and commit the files.

### `<file>: error: "xx" is not one of the languages of the project (it, pt-BR): add it to i18n.locales of xaendar.json, or give another language with --locale`

- **Cause:** `xd import-i18n` of a file whose `trgLang` is not a key of `locales`. Other messages of the command, each with the file: `The file has no valid trgLang … give it with --locale`, `Not an XLIFF 2.0 file` (a 1.2 file says so), `"<id>" is not a message of the project: skipped` and `The source of "<id>" is no longer "…"` (warnings), `"it_IT" is not a language tag` and `<file> holds no message: run xd extract-i18n first`.
- **Fix:** Add the language to `locales`, or pass `--locale it`; ask for XLIFF 2.0 files (XLIFF 1.2 is not read).

### `✖  --locale de: de is not a language of the project, whose xaendar.json builds en, it.`

- **Cause:** `xd build`, `xd prerender` or `xd start` with a `--locale` that is neither the `sourceLocale` nor a key of `locales` of the `i18n` section (the tag is read in any case, `IT` is `it`). Nothing is built.
- **Fix:** Give one of the languages listed, or add the language to `locales`.

### `✖  --locale it: xaendar.json has no i18n section, so the project is built in no language: add { "i18n": { "sourceLocale": "en", "locales": { "it": "locale/messages.it.json" } } }.`

- **Cause:** `--locale` given to `xd build`, `xd prerender` or `xd start` in a project without the `i18n` section (`served in no language` for `xd start`).
- **Fix:** Add the section, or leave `--locale` out.

### `✖  --locale it builds the application in one of its languages: the libraries of a workspace are built in none.`

- **Cause:** `xd build ui --locale it`, or `xd build --libs --locale it`: a library is built once, whatever the languages of the application.
- **Fix:** Leave out `--locale`, or build the application with it: `xd build --app --locale it`.

### `✖  The folder of the build, <path>, is the project or outside of it: with i18n each language is built into its own folder in it, give build.outDir of vite.config.ts a folder of the project, as dist.`

- **Cause:** A project with the `i18n` section whose build folder is the project itself or outside of it: each language is built into `<folder>/<locale>`, which would write into the project. With `ssr`, `The folders of the build of the browser, <path>, and of the server, <path>, share no folder of the project` is the same check on `outDir` of Vite and `ssr.outDir`.
- **Fix:** Use folders of a common folder of the project, as `dist/client` and `dist/server` (the defaults of `xd new --ssr`).

### `✖  The base of the project, "./", is relative: with i18n each language is served below its own path, give base of vite.config.ts a path (/) or a URL.`

- **Cause:** A project with the `i18n` section whose `base` of `vite.config.ts` is relative (`./`, empty): the base of each language is the one of the project followed by its tag, which needs a path or a URL.
- **Fix:** Set `base: '/'` (or the path or URL the application is served from).

### `The i18n option of the plugin has the locale "x y", which is not a language tag (a BCP 47 tag, such as "it" or "pt-BR")`

- **Cause:** The `i18n` option of `xaendarPlugin()` with a `locale` that is not a BCP 47 tag, in a project driving Vite directly (`xd build` passes the canonical tag of `xaendar.json`).
- **Fix:** Give a tag such as `it` or `pt-BR`.

### `✖  Cannot prerender it: <message>`

- **Cause:** `xd prerender` runs each language in a process of its own and could not start the one of that language; a language failing prints its own error and the command stops there, with the exit code `1`, the languages after it not prerendered.
- **Fix:** Fix the error printed above, then run `xd prerender`, or `xd prerender --locale <tag>` for that language.

### `✖  --locale it: the project speaks every language in one build ("mode": "runtime" in the i18n section of xaendar.json): run the command without --locale.`

- **Cause:** xd build, xd prerender or xd start with --locale in a project in the runtime mode, which has no build of one language.
- **Fix:** Run the command without --locale; open /it/ to see a language.

### `✖  Invalid i18n.url in <path>: expected left out unless i18n.mode is "runtime": the builds of each language are always served below its prefix.`

- **Cause:** The i18n section has url without "mode": "runtime". A value of url other than "prefix" and "none", and one of mode other than "build" and "runtime", are refused with the same words.
- **Fix:** Remove url, or add "mode": "runtime".

### `error: option '--i18n [mode]' argument 'my-app' is invalid. Give build (a build for each language) or runtime (one build holding every language), or write the name of the project before the option: xd new my-app --i18n.`

- **Cause:** xd new --i18n my-app: the word after --i18n is read as its mode.
- **Fix:** Write the name first: xd new my-app --i18n, or xd new my-app --i18n runtime.

### `"/users/new": never reached, the route "/users/:id" before it matches every path it would`

- **Cause:** A warning of `xd build` and `xd start` on a table written with `defineRoutes` (`src/app.routes.ts [Ln 5, Col 11]`), with the rules of `checkRoutes`. The others: `"/users/:name": the same path as a route before it, which always matches first`; `"/docs/**/intro": the segments after "**" are never read, "**" takes the rest of the path`; `"/old/:id": its redirectTo "/users/:user" reads ":user", which its path does not give`; `"/users/:id?": ":id?" is a parameter named "id?": for an optional one write ":id" in a route nested in the one without it` (also `:id(\d+)`, `:rest*` and a lone `*`, which are names and texts here).
- **Fix:** Move the specific route before the general one (or give the general one a `canMatch`), remove the duplicate, end the path at `**`, name in `redirectTo` the parameters of the path, write an optional parameter as a nested route (`{ path: 'users', load, children: [{ path: ':id' }] }`), a checked one as `:id` with a `canMatch` guard, the rest of the path as `**`.

### `Nothing declares --app-acent, and var() gives no other value: the declaration reading it has no effect. Did you mean --app-accent?`

- **Cause:** A `var()` without a second value reads a custom property no stylesheet declares and no template or script gives a value to. The name most like it is suggested when there is one.
- **Fix:** Write the name as it is declared, declare it, or give `var()` a second value when it may be missing.

### `Nothing declares --app-acent: var() always gives its other value. Did you mean --app-accent?`

- **Cause:** A `var()` with a second value reads a name nothing declares, almost the one of a design token: the second value hides the mistake.
- **Fix:** Write the name of the token.

### `Nothing reads --app-acent: the value given to it has no effect. Did you mean --app-accent?`

- **Cause:** A template (`style.--app-acent`) or a script (`setProperty`) gives a value to a name no stylesheet reads, almost the one of a design token.
- **Fix:** Write the name of the token.

### `--app-bg has a value only under .dark: elsewhere the declarations reading it have no effect. Declare it in :root too.`

- **Cause:** A token is declared for a theme alone, while the other tokens of that theme have a value out of it too, and a `var()` without a second value reads it.
- **Fix:** Declare it in `:root` too.

### `--app-bg is registered as a color with @property: its light-dark() is chosen where it is declared, so a part of the page with another color-scheme keeps the color of the page. Remove the @property, or declare the two colors in the rules of each theme.`

- **Cause:** A custom property registered as a `<color>` is computed on the element declaring it: what is inherited is one color, no longer the choice between two.
- **Fix:** Remove the `@property`, unless the token is animated; else declare a color for each theme.

### `Cannot find src/token.css, which the design tokens list: write the path of a stylesheet from <path>, as src/tokens.css, or the one a package installed exports, as @acme/ui/tokens.css.`

- **Cause:** An entry of `tokens` is neither a file of the project nor one an installed package exports.
- **Fix:** Correct the path, which starts from the folder of `xaendar.json`, or install the package.

### `Cannot find the folder ../ui, whose design tokens are to be checked: write its path from <path>.`

- **Cause:** An entry of `folders` of `designTokens()`, or the `root` of a library in `libs`, leads to no folder: its files are not checked, and the names they declare are not known.
- **Fix:** Correct the path, which starts from `dir`, the root of Vite when it is left out, or from the folder of `xaendar.json`.

### `Cannot leave out android/**: exclude takes the paths of folders and files from <path>, not patterns.`

- **Cause:** An entry of `exclude` of `designTokens()` holds a `*`: it names no folder and leaves nothing out.
- **Fix:** Write the path of the folder alone (`android`): everything in it is left out.

### `No page loads the design tokens: Vite links them only to a page it reads from an index.html. Write import 'virtual:design-tokens.css'; in the layout of the pages.`

- **Cause:** The framework writes its pages without an `index.html`, as SvelteKit and Astro do, and no file of the project imports the stylesheets of the tokens.
- **Fix:** Import `virtual:design-tokens.css` in the layout every page uses, or the stylesheets themselves.

### `The custom properties cannot be checked: <message>`

- **Cause:** The check of the design tokens failed, not the project: the build and the dev server go on without its warnings.
- **Fix:** It is a defect of the check: open an issue with the message.

### `@acme/ui publishes design tokens no page loads: its components read custom properties without a value. Add "@acme/ui/tokens.css" to the tokens of xaendar.json, before your own.`

- **Cause:** The project uses a library publishing design tokens, but neither `tokens` nor an import names its stylesheet, and the project does not declare all of them itself.
- **Fix:** Add the stylesheet to `tokens`, or give every token of the library a value of yours.

### `Cannot find <path>, which the tokens of the library @acme/ui list: write the path of a stylesheet from its folder, as src/tokens.css.`

- **Cause:** An entry of `tokens` of a library, in `libs`, leads to no file.
- **Fix:** Correct the path, which starts from the `root` of the library.

### `The tokens of the library @acme/ui read ./a.woff2, a file its package does not hold: write its content in a data: URL, or an absolute URL.`

- **Cause:** A stylesheet of the tokens of a library names a file with a relative `url()`. The package holds the stylesheet alone.
- **Fix:** Write the content in a `data:` URL, or an absolute URL.

### `✖  No xaendar.json found: run xd add inside a project.`

- **Cause:** xd add outside of any project: no folder from the current one up holds an xaendar.json.
- **Fix:** Go to the folder of the project and run it again; without one, install the package with npm.

### `✖  The packages of the project are not installed: run npm install in <path>, then the command again.`

- **Cause:** xd add in a project whose packages are not installed, as in a repository just cloned: the version to add is the one of the packages the project has.
- **Fix:** Install the packages of the project, then run the command again.

### `✖  This is xd 1.6.0, and the project has the version 1.5.2 of the packages of Xaendar, which work only with each other's same version: run the command with npx @xaendar/cli@1.5.2, or update the project first with npx @xaendar/cli@latest update.`

- **Cause:** xd add run by a CLI that is not the one of the project, such as the global one, in a project with another version of the packages: it would add its own.
- **Fix:** Install @xaendar/cli in the project, with the version of its other packages, or do what the message says.

### `✖  xd add does not know "zod": it adds library, pwa and storybook, each with its own command, and the packages common, di, directives, forms, http, i18n, reactivity, router, router-directives, ssr.`

- **Cause:** xd add with a name it does not know: a package the project has from the start, a package of someone else, or a mistyped one.
- **Fix:** Write one of the names of the message. The other packages are installed with npm.

### `✖  No xaendar.json found: run xd add pwa inside a project.`

- **Cause:** xd add pwa outside of any project: no folder from the current one up holds an xaendar.json.
- **Fix:** Go to the folder of the project and run it again.

### `✖  <path>/xaendar.json has "pwa" already.`

- **Cause:** xd add pwa in a project that has a service worker already, or gave it up with `"remove": true`.
- **Fix:** Edit `pwa` in `xaendar.json`.

### `[pwa] Browsers will not offer to install the application, because of manifest.webmanifest: its icon "icon-192.png" does not exist: add it to the public folder`

- **Cause:** The web app manifest lacks something browsers ask for: a name, a `start_url`, a `display` of an application, icons of 192 and 512 pixels, not only `maskable` or `monochrome` ones. Each line of the message names one. The application works, offline too, but is not installed.
- **Fix:** Add what the message names: for an icon, the file in the public folder and its entry in `icons`, without `purpose`; a `maskable` icon goes in an entry of its own.

### `[pwa] Every visitor downloads videos/intro.gif in advance (4.2 MB): add it to "lazy" to store it the first time it is used, to "exclude" to leave it to the network, to "include" if the application needs it to open.`

- **Cause:** The service worker stores every file of the build a page may need, and this one is over 2 MB.
- **Fix:** Add its path to `lazy` of `pwa` in `xaendar.json` to store it the first time a page uses it, or to `exclude` to leave it to the network. What the application needs to open, such as its main script, goes in `include`: a file chosen there gives no warning.

### `[pwa] "include" has "models", which matches no file to store: write "models/**" for the files of a folder, "**/*.glb" for the ones of a type in any folder.`

- **Cause:** A pattern of `include` or `lazy` in `pwa` finds no file in the build, so nothing more is stored. It is matched against the whole path of a file: `models` is not what the folder holds, and `*.glb` looks only in the root. Nor do they ever take the pages of a server, a name without an extension in the root or one starting with a dot.
- **Fix:** Write `models/**` for the files of a folder, `**/*.glb` for a type of file in any folder, or remove the pattern.

### `Cannot find offline.html, the "offline" page of the plugin pwa, in <path>: write it in the public folder.`

- **Cause:** `offline` of `pwa` names a page the build does not have.
- **Fix:** Write the file in the public folder, or correct the name.

### `The "offline" page of the plugin pwa is for the pages of the server ("pages": "network"): the ones of the application open without the network.`

- **Cause:** `offline` in a project rendered in the browser, whose pages open without the network: the page would never be shown.
- **Fix:** Remove `offline`.

### `Cannot find <path>, the "worker" of the plugin pwa: write its path from <path>, the root of Vite.`

- **Cause:** `worker` of `pwa` names a module that does not exist.
- **Fix:** Correct the path, which starts from the folder of `xaendar.json`, or from the root of Vite for the plugin used alone. Without `worker`, `src/service-worker.ts` is used when there is one.

### `The plugin pwa needs an index.html in the build for "pages": "shell", which <path> does not have: use "network" for pages the server answers.`

- **Cause:** The plugin used outside of the CLI with `pages: 'shell'`, in a build without pages.
- **Fix:** Write `pages: 'network'`, or leave the option out.

### `The "file" of the plugin pwa is a name, not sw/worker.js: the service worker has to be in the root of the build, since it answers for the pages and the files below its folder.`

- **Cause:** `file` of `pwa` names a folder. A service worker finds the files of the build next to itself and answers only for what is below its folder.
- **Fix:** Write a name alone, `worker.js`. When it is the service worker of an earlier tool, leave `file` out and write at the old path, in the public folder (`public/sw/worker.js`), a script which gives it up: it calls `skipWaiting()` on `install` and `registration.unregister()` on `activate`.

### `The plugin pwa needs the files of the build on the origin of the pages, not on https://cdn.example.com/: browsers accept a service worker only from there, and it finds the files next to itself.`

- **Cause:** The `base` of Vite is the URL of another origin, such as a CDN, or its `renderBuiltUrl` gives one. The service worker would be there too, or would store files the pages do not ask for.
- **Fix:** Write the path of the application (`/`, `/app/`) as `base`, without `renderBuiltUrl`, and have the site serve the files, the CDN in front of it if there is one, or take `pwa` away. `"remove": true` works with the files anywhere.

### `✖  No xaendar.json found: run xd add storybook inside a project.`

- **Cause:** xd add storybook outside of any project: no folder from the current one up holds an xaendar.json.
- **Fix:** Go to the folder of the project and run it again.

### `✖  No xaendar.json found: run xd <command> inside a project.`

- **Cause:** xd build, xd start or xd preview in a folder that is no project: no folder from the current one up holds an xaendar.json, and the current one has neither a Vite configuration nor an index.html.
- **Fix:** Go to the folder of the project and run it again, or create one with xd new.

### `✖  Port <port> is already in use`

- **Cause:** Another program, often another xd start or xd preview, listens on the port of xd preview --port, or on the one of a vite.config.ts with strictPort.
- **Fix:** Stop that program, or give another port. Without strictPort xd start takes the next free one.

### `The server answers the pages below /, the <base href> of index.html, while they load their files below /shop/, the base of Vite, where it finds none, unless a proxy removes that path: write <base href="/shop/" /> first in the <head> of index.html, and give renderPage() and renderToStream() the same base`

- **Cause:** A warning, not an error, of a project with `ssr`: the `base` of `vite.config.ts` and the `<base href>` of `index.html` are two paths. The build works, but the server answers a 404 to the scripts and the stylesheets of its pages, and no page of `xd prerender` below the folder.
- **Fix:** Write the same path in both, and in the `base` of `renderPage()` and `renderToStream()`. Nothing to correct when the files are on another server below a path of their own or, in an application without the router, when a proxy removes the folder before the server.

### `The TypeScript configuration of the project cannot be read:`

- **Cause:** The `tsconfig.json` of the project or of a library, a file it extends or one of its `references` is missing or not valid: the lines after the message give the file, its line and what TypeScript says (`TS6053: File '<path>/tsconfig.app.json' not found`). The files of the project and its options would be the default ones, and `xd extract-i18n` would write an empty catalog: `xd build`, `xd prerender` and `xd extract-i18n` stop before writing anything. `xd start`, `xd test` and the editor tell it once and go on with what TypeScript understood.
- **Fix:** Correct the file, or put back the missing one, a `tsconfig.app.json` renamed or not copied for example: `npx tsc -b` shows the same errors.

### `✖  The build holds no page to serve: run xd build before xd preview, or xd prerender in a project with ssr, whose npm run serve renders each page on request.`

- **Cause:** xd preview in a project never built, or, with ssr, after xd build alone, whose index.html is the empty template the server fills: it would be served as a blank page.
- **Fix:** Run xd build, then xd preview. In a project with ssr run xd prerender instead, which builds the project and writes its pages; for the pages rendered on request, run npm run serve after xd build.

### `✖  vite.config.ts: ReferenceError: prot is not defined`

- **Cause:** The code of the Vite configuration of the project, or of a plugin written in it, threw the error the message gives.
- **Fix:** Correct the configuration. With the variable DEBUG set (DEBUG=xd npx xd start) the command prints the stack too, where the lines are the ones of the compiled configuration.

### `✖  The project has Storybook already: <path>/.storybook exists.`

- **Cause:** xd add storybook in a project with a `.storybook` folder.
- **Fix:** Edit its `main.ts`: `framework: '@xaendar/storybook'`, once the package is installed.
