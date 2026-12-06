---
paths:
  - "packages/compiler/**"
---

# @xaendar/compiler

Turns a template into a JS render-function body plus a type-check result. **Not** dependent on `core`: the generated code targets core's runtime (`template-runtime.md`) without a dependency edge.

## Pipeline

`lexer` → `parser` → `type-checker` (metadata of `@import`s via a caller-supplied `ContextCache`) → `generator`, each a subfolder with the same layout. `compile()` is overloaded on `CompileOptions`: `baseDir` → only `TypeCheckResult` (editor); `signals` → only JS; both → `{ javascript, typescript }`.

`public-api.ts` exports the generator internals `ssr-compiler` builds on and the helpers both generators must apply alike (`getTextSeparators`, `isLastRenderedChild`, `getReadForVariables`, `readsName`, `resolveCaseValues`, `mapContentTemplates`, the styling utils, the URL checks): change them with both generators in mind and run the `ssr-compiler` specs.

## Names, strings, limits

- Names the template writes (tags, attributes, directive selectors, event names except a key event's key) reject what HTML rejects, plus `\` and control characters (`isForbiddenNameChar`); element refs are JavaScript names. Both generators write names as they are, `'${name}'`: never escape a name in a generator, reject it at the source.
- Values (texts, static attribute values, keys of key events, module paths in the `import`s of generated and type-check code) go through `toStringLiteral`; `import()` types are read back with an escape-aware regex and `fromStringLiteral`.
- `<script>` and `<style>` are parser errors anywhere, any case (`assertAllowedTag`); specs of raw text elements use `<xmp>`.
- The parser nests at most `MAX_DEPTH` (512) nodes: every stage walks the AST recursively.

## Expressions and variables

- The type-check's mapping table is keyed by the shim's lines as TypeScript counts them (`buildMappingTable`): a generated `Line` copying an expression or a type written on several lines (or holding `U+2028`/`U+2029`, a lone CR) is several lines, each with its part of the mappings (`splitMappings`); keyed by `Line`, every later diagnostic was moved, an error read as an event warning.
- Literals and groups of expressions and types are read only by `ExpressionScanner` (lexer; elsewhere `findEnd`, `findClosing`, `splitTopLevel` of `balanced-text.utils`): new constructs use them, never a scanner of their own.
- A cast `as Type` closes a whole interpolation or event parameter (CAST token), or sits on a call argument. Only the type-check reads it; the JS drops it like `!`. The shim writes the type with its comments blanked out (`castExpression`): copied, a `//` would comment out the rest of the shim line and the binding check, a `/* @ts-ignore */` silence the next line.
- Template variables are values, read as `_read(context, depth, slot)`, never called; calling one is reported (`describeVariableCall`, TS 2349) unless it holds a function.
- A binding reading variables gets their template-unique ids as a module constant (`const _reads0 = [0];`) so a scope refresh reruns it. An expression reading no name is constant (`isConstantExpression`: `_setExpression*`); others use `_setReactive*`, the runtime deciding whether they are effects.
- A `@for` body declares only the variables it reads (`getReadForVariables`), and a `@catch (error)` or an `@error (error)` declares its error, and writes it into its slot, only when its content reads it (`readsName`, in both generators): an `Error` kept by a scope holds the stack of the call that threw, and what it was running. The analysis (`collectReadNames`: `walkTemplate`, `collectReads`) may be wider than needed, never narrower: a new construct holding an expression or code must be visited by `walkTemplate`, which gives the values of a `@case`, kept as texts, to `expression` parsed (`_walkCaseValues`).
- `@case` values are expressions: the parser splits a `@case` on its top-level commas and validates each value (`readCaseValues`), and both generators resolve them with `resolveCaseValues`: literals stay a constant array, values reading names (members, imports, variables) a module function (`case0_0$values`, `div0$case`) whose variables join the reads of the `@switch`; core's `_selectBranchIndex` calls it when the case is reached. The type-check resolves them alike (`mappedCaseValue`).

## Generated code

- Creating and adopting nodes use the same code. Layouts are written last (`LAYOUT_PLACEHOLDER`), since children are generated after their element.
- An element is rendered by the runtime function of what it holds (`getRenderFunction`): structural directives, then a ref, content templates, shared attributes or static content, then directives or conditional bindings, else plain. Never emit `_renderElement`, which keeps all of them in the bundle.
- Everything passed to the runtime is identical across instances, so it is declared once per module: one constant per element/block (`declareConstant`) and one module function per expression (`declareFunction`/`declareExpression`). Functions receive the context (handlers then `$event`; the track then item and implicit variables) and read members as `this`; block functions are never `.bind(this)`.
- A name a template declares (`@let`, a ref, a template, its parameters, the error of `@catch`/`@error`, the item and the aliases of a `@for`) is an identifier that `findReservedName` accepts: not `root`, `$event`, `__…`, `$$…`, nor a word a strict module cannot declare (`let`, `static`, `package`, `await`, `eval`, `arguments`…; the generated code declares the variables of a `@for` as parameters of its track function, the type-check every variable).
- Names: element/block + `$` + role (`td0$on_click`, `div0__if0$if`), a number appended when taken. A node's name is its encoded prefix plus its index (`getIdentifier`), `__` after its parent's: `-` becomes `_`, `_`, `$`, a second `-`, `.`, `:` and characters no identifier holds become `$u`, `$z`, `$m`, `$o`, `$q`, `$x<hex>x` (letters no role suffix starts with), and a prefix ending with a digit or `_` gets `$` before the index (`h1$0`): two nodes never share a name. Lists a configuration does not declare are omitted.

## Metadata and imported modules

- Decorators are matched by the name `@xaendar/core` exports them with (`readDecoratorPath`): imported under another name (`Property as Prop`) or through a namespace (`xd.Property.required`, `xd.Query.contentTemplate`) too; a name not imported from core is read as written.
- `modulePath` is the file declaring the class, also through a barrel (`resolveExportedClass`): the generated code imports it and the type-check references the class through it (`getOwnerType`), never `typescriptNodes`. A compiled-library class (`library` set) has no `typescriptNodes`/`templateUrl`: `modulePath` is its declaration file, the code imports `importPath ?? modulePath`.
- Inputs are emitted by property name, never alias; binding an aliased input by its property name is a type-check error (`assertNotAliasedProperty`). An input a host directive exposes is emitted by its exposed name through the `ExposedInput` setters, in `ssr-compiler` too.
- An input declaring `attribute` of `@Property` has `ComponentPropertyMetadata.attribute` (`findAttributeName`, named as the runtime does; `false` none), carried by the library manifest, never by an exposure. Its static value is not type-checked (bare allowed); both generators write it with `_setAttributeInput`.
- `findWebComponentErrors` is the single source of the `@WebComponent` errors the source file alone tells (`extends` included), for the build (`transform`) and the editor (`getComponentDiagnostics`); `describeSelectorConflict` likewise. `ssr: { render: false }` becomes `clientOnly`.
- Decorator options are read as the runtime receives them, through `utils/decorator-options`: `unwrapOption` drops parentheses, `as`, `satisfies`, `<T>` and `!`; `findOption` matches a name written as an identifier or a string (the last one wins); `getStringOption` takes a template literal without substitutions too. What still cannot be read is an error of `findWebComponentErrors`, never left out silently: a spread or a computed name among the options of `@WebComponent`, `ssr`, `@Property`/`@Model` (`reportInputOptions`, the component's own inputs) or a host directive, an `alias` that is not a string, `hostDirectives` or its exposures in another shape (`describeUnreadableHostDirectives`). An `attribute` given by a name is read as a converter (the kebab-case name).
- Customized built-in elements: `extends` → `ComponentMetadata.extends`, `templateUrl` then optional (build-tools, language-core and the language server skip a template-less one). The parser moves a static `is` into `ElementNode.is` (never bound, in a branch, `attr.is` or on a custom element); every lookup of an element's component goes through `getElementSelector(node)` (`is ?? tagName`, also for ssr-compiler and language-core); `assertExtendedTag` checks the tag against `extends`.
- Host directives are inherited (`collectHostDirectiveSources`). `findHostDirectiveErrors` reports what the runtime rejects at registration, with the same messages: on the exposure for the class's own declarations, on the class name for an ancestor's.
- Element scopes (`createScope`):
  - `<legacy:acme-button>` → `ElementNode.scope` plus tag name (a scope only before a custom element name); a directive keeps its selector as written (`splitScopedSelector`).
  - An imported symbol gets the `scope` its module exports (`readScopeExport`, read statically); `resolveTemplateImports` resolves its entries into metadata copies keyed by the qualified selector, holding `scope`, and rejects two scopes of the same name. The client generator reads them through `withScopedMetadatas`.
  - The client generator ends a module with the development check of unscoped classes (`getGlobalChecks` → `_checkGlobals` inside `if (typeof __XAENDAR_DEV__ !== 'boolean' || __XAENDAR_DEV__)`, which production drops with its imports, though the bundler still checks they are exported: the static module of build-tools exports each class it replaces). Left out: scoped selectors, customized built-ins, `@import lazy`, what only a `@hydrate`/`@defer` renders, metadata without module.
- `getDeferredModules` gives each `@hydrate`/`@defer` the modules only its content renders (not a `@defer`'s `@placeholder`/`@loading`/`@error`), emitted as `load`; build-tools drops their static imports.

## Blocks

- `@client`'s `@placeholder`, `@try`'s `@catch` and `@defer`'s `@placeholder`/`@loading`/`@error` are members of their node, never list nodes: walkers read them explicitly. A listener in a `@client` placeholder is an error (the browser replaces it); in a `@defer` placeholder it is allowed.
- Elements are created with `_createElement`, which constructs components inside a `@try`.
- `@defer` without triggers gets `idle`. `@hydrate` triggers: `never` alone, no element refs; `@defer`: no `never`. `checkVariableOrder` checks options and `when`, not refs (read after the render).
- `checkTriggerTargets` and `checkServerBlocks` (`ssr` `undefined` = unknown, passes) run on the whole template, so the editor keeps checking block contents.
- `@default never;` is `exhaustive` of the switch nodes, never a branch, ignored by the generators; the type-check writes `default: __switch<offset> satisfies never;`.

## `@for`, `<template>`, `@render`

- `@for` iterates what core's `_forItems` accepts (`FOR_ITERABLE` rejects strings). `FOR_IMPLICIT_VARIABLES` is in track-parameter order. `@empty` has its own scope without the loop variables.
- `<template>` declares a template only when its first item is a name directly followed by `(` (`expectsTemplateDeclaration`); otherwise it is a standard element whose static `content` is written as is, any binding, block or ref inside being a parser error.
- `@render` calls a template in scope or any expression (`RenderNode.calleeExpression`), type-checked against `__Template<Params>`, shaped like core's `TemplateRef`. `<template name()>` children of a component's element are passed to it (`mapContentTemplates`: each by its own function `getTemplateKey`, never by name); an error with structural directives.
- Content templates (`ComponentMetadata.contentTemplates`, from `@Query.contentTemplate*` with a string literal, inherited, carried by the manifest): `declareContentTemplates` checks names, required and single templates, and each template's parameters with `satisfies (...params: __Expected<start>) => void`, mapped onto its name. A library component whose manifest lacks them is not checked. `ComponentMetadata.unknownContentTemplates` (a query naming its template otherwise than with a string, a mixin base `extends Mixin(Base)` that is not `customElementOf`, a library base whose manifest describes none) lets a template under an unknown name pass, the known names still checked; a library component carrying it gets no `contentTemplates` in its manifest. A query on an accessor with a private or computed name gives `unknown[]`. A generic component receiving templates is instantiated flat (`getInstantiationSuffix`).
- A template parameter without type or default is typed `__Expected<start>[i]` when the template has expected parameters, else a type-check error (`x?` and `x:` stay parser errors). The tolerant type-check declares a failing template's function `(..._params: any[])`, since its scope's declaration reads it.
- Static attributes on `<template name()>` (bound ones are parser errors) are allowed only on content templates.
- A name several templates of one scope share (columns, `row` of two components) is declared once and registered with `addRepeatedTemplate`: reading it is an error (`assertSingleTemplate`).

## Bindings and events

- `[(value)]="count"` is desugared by `parseTwoWayBinding` into an attribute and a `valueChange` event calling `count.set($event.detail)`, both marked `twoWay`; only the checks read `twoWay`. `@Model` is read as `@Property` plus the event `<alias or name>Change`.
- Key events keep `name` as written; the `key` filter (`parseKeyEvent` of `@xaendar/internals`) is written into the handler (`if (_isKey($event, 'enter', 0)) …`). A key event making the same call as the last filtered listener of its event joins it (`||`). N.B. Deliberate, to save memory: the filter is never kept in the listener; unfiltered listeners and different calls are never joined, so listeners run in written order. `$event` is typed by the DOM event, never an `@Event` named like the key event.
- A handler is resolved like an expression, keys included (`handlers[kind]` → `this.handlers[this.kind]`); the type-check reads its head on `root` unless it is a variable, a ref or an import (`resolveHandler`), so a global head (`alert`, `console.log`) is an error. `extractComponentMembers` lists as shadowing the members of the native class (`findNativeClass`, else `HTMLElement`) and of `Object.prototype` named like a global (`focus`, `scrollTo`, `on…`, `toString`): generator, type-check and warnings read them on the component.
- With `strictEvents` (default `true`) an unknown native event name is a warning; key events and `customElements` are not checked.
- `security.rejectUnsafeBindings` (default `true`): the type-check rejects an expression bound to an attribute the browser runs or lifting a restriction (`assertSafeBinding`; static values and inputs allowed). The generators read no option, only flag URL bindings. A library's templates are type-checked with the defaults.
- An element's `class`, `style` and `part` (with `class.x`/`style.x`/`part.x`) are each mapped once (`mapStyling`) into one indexed binding site per attribute, unless a component declares an input with that name; directives get their source `order`.
- An attribute without value (`<div popover>`) is `value: ''` plus `bare: true`, written empty everywhere; only the checks read `bare`.
- `attr.x` keeps `name` as written (so no input is found) plus `attribute`, and is always written with the attribute setters. `x`/`attr.x` count as one attribute where `x` is not an input. Non-input attributes of a component or of an element applying directives are `shared` (`RenderElement.shared`). `findReflectedInputs` warns on inputs named like a reflected attribute.

## Libraries and static components

- `findComponentLogic`/`findModuleLogic` prove a component static for build-tools: what they cannot read counts as logic, each case with a reason for the build report: a class decorator other than `@WebComponent` (`@Provide`), an option through a spread or a computed name, a field or a module variable reading a global only the browser has (`findNodeLogic`, as a method body), an `export default` of anything but a value, a class of the module other than a component (its own logic read with it) holding a decorator (`@Directive` defines itself when the module is evaluated), a static block or a static field computed by code.
- Only a library component carries `ComponentMetadata.parts` (from its manifest): a project's are read from its template by language-core (`collectTemplateParts`).
- A class extending a class of a compiled library (a `.d.ts` keeping no decorator) inherits the inputs, events and content templates of its manifest (`collectLibraryBindings`, the library's ancestors included, so the walk stops there); a generic one's types get the type arguments of the `extends` clause, `any` for the missing ones (`bindTypeArguments`; the manifest keeps no default). Such an input has no `declaration`: a conflict points at the class's property, and overriding it keeps an event named as its change event.
- `xaendar-manifest.json`: one declaration per exported class keyed `<module>#<ClassName>`; a component of a package without `ssr` gets `clientOnly`. `utils/package-libraries` caches by `package.json` mtime and rejects another `schemaVersion` or an incompatible `@xaendar/core`.
- A manifest is untrusted input (`findInvalidDeclaration`): class names and input properties are identifiers, selectors and input/event names hold no `isForbiddenNameChar`, `module`/`types`/`xaendar.manifest` are `./` paths inside the package, `name` is the package's, every export has its declaration, `parts` are names without whitespace, `,` or `:` (`open` only `true`); lookups by name go through `Object.hasOwn`.
