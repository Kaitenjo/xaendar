# Template syntax

The whole template language of `*.xd.component.html` files. Templates are HTML5 plus the constructs below; they are compiled at build time into direct updates of single DOM nodes and type-checked against the component class.

## Text

```html
<!-- Interpolation: any expression, always reactive, always a text node -->
<p>Hello { name() }, you have { count() + 1 } messages</p>
<p>{`${count()} items`}</p>                 <!-- template literal -->
<p>{ user()?.name ?? 'anonymous' }</p>

<!-- Characters with a meaning: write a character reference, as in HTML, or an interpolation -->
<p>&commat; &lt; &lbrace; &rbrace;</p>
<p>{ '@' } { '<' } { '{' } { '}' }</p>

<!-- Elements without content are self-closed, native ones included; attribute values always in double quotes -->
<input type="text" />
<br />
<div class="spacer" />
```

- Interpolations are single braces `{ expr }`, never `{{ expr }}`, which is an error (an object literal, accepted only by an input).
- Self-close every element without content, native ones included: `<div class="spacer" />`, not `<div class="spacer"></div>`. Void elements require it.
- A literal `@`, `<`, `{` or `}` in text must be written as a character reference (`&commat;`, `&lt;`, `&lbrace;`, `&rbrace;`) or an interpolation (`{ '@' }`, `{ '<' }`, `{ '{' }`, `{ '}' }`). This includes package names in prose (`&commat;xaendar/core`) and e-mail addresses.
- Character references (`&lt;`, `&amp;`, `&#64;`, …) are decoded in text and static attribute values, as in HTML. Line breaks inside a text are kept, as in HTML.
- HTML comments `<!-- … -->` in the content are dropped from the output; inside a static attribute value or an expression (`title="a<!--b-->"`, `{ '<!--' + x() }`) they are text, as in HTML.
- An attribute value starting with `{` is bound, and holds that one expression only: to join text and values bind a template literal, ``title="{ `Hello ${name()}` }"`` (`title="{ name() } b"` is an error). A value not starting with `{` is static, its braces kept as text (`title="a { b }"` is exactly that).
- An attribute without a value (`<div popover>`, `<input disabled />`) is empty, `popover=""`, as in HTML, in the browser and on the server; only a component or directive input needs a value, unless it declares `attribute`.
- Whitespace-only text holding a line break is dropped: elements or interpolations on separate lines render joined (write `{ ' ' }` between them). A space between them, or next to a block, on the same line stays: `{ first } { second }`, `{ price } @if (old) { … }`; the one just inside a tag or the braces of a block is dropped, as is the one a template starts and ends with, next to a text too (the final line break of the file renders nothing). Inside `<pre>`, `<listing>`, `<xmp>` and `<textarea>` all whitespace is content, rendered as written, the line breaks laying out a `@for` included; only the line break right after the opening tag is dropped, as in HTML. Whitespace is the ASCII whitespace of HTML (space, tab, line break, form feed): a no-break space, written as the character or as `&nbsp;`, is content and always stays (`<td>&nbsp;</td>` keeps its text).

## Bindings and events

```html
<!-- Native elements: attributes, set with setAttribute -->
<a href="/home" title="{ tooltip() }" class="link">Home</a>

<!-- A class, on native elements and components: present while the value is truthy -->
<li class="task" class.done="{ task().done }">…</li>
<div style.width.%="{ progress() }" style.--accent="{ color() }"></div>

<!-- Components: inputs, set as InputSignals -->
<x-card heading="Static string" count="{ 3 }" user="{ user() }" />

<!-- Events: one method call, also on what other calls return; arguments are literals, members, loop variables, property accesses or $event -->
<button (click)="save()">Save</button>
<button (click)="dialog()?.close()">Close</button>
<button (click)="cart().items[0]?.remove(1)">Remove</button>
<input (input)="type($event)" />
<x-picker (valueChange)="pick($event)" />
<input (keydown.enter)="save()" (keydown.control.s)="save()" (keydown.escape)="close()" />

<!-- Two-way binding of a model (@Model): a writable signal, named without braces and without () -->
<x-stepper [(value)]="quantity" />
<x-toggle @@tracked([(on)]="enabled") />
```

- An attribute value is either fully static or one expression. `class="btn { kind() }"` is the literal string `btn { kind() }`; write `class="{`btn ${kind()}`}"`.
- `class.name="{ expr }"` toggles one class by the truthiness of a value of any type (`null`/`undefined`: no opinion); it works inside conditional bindings (the class is removed with its branch) and wins over the `class` string. Its value is always an expression in braces. The name is any class without spaces, the ones of Tailwind included (`class.w-1/2`, `class.text-[12px]`, `class.[&>p]:mt-4`, `class.bg-(--accent)`); one holding a double quote, a `<` or, outside of its brackets, `=`, `>`, `'`, `\` or a brace goes through `@@class`. A class is toggled once per element, and never inside the parentheses of a directive.
- `style.name="{ expr }"` sets one style property: kebab-case or camelCase (`style.background-color`, `style.backgroundColor`), optionally followed by a unit the value receives (`style.width.px="{ 120 }"` writes `120px`, `style.height.%`), or a custom property (`style.--accent`); a vendor prefix starts with a hyphen however it is written (`style.-webkit-line-clamp` and `style.webkitLineClamp` both set `-webkit-line-clamp`). The value is a string or a number (a number with a unit: the unit must be one of CSS, `style.width.foo` is an error); `null`, `undefined` and `''` are no opinion; a value ending with `!important` is set with that priority. Same rules as class bindings: inside conditional bindings, winning over the `style` string, once per element, never inside a directive. Brackets declare only two-way bindings, `[(x)]` (`[attr]`, `[attr.x]`, `[class.x]`, `[style.x]` are errors: drop the brackets).
- `part.name="{ expr }"` toggles one part of the element (the names `::part(name)` styles it by from outside its shadow root) like a class: truthy present, `null`/`undefined` no opinion, merged part by part with the static or bound `part` string; one name without whitespace, `,` or `:`; once per element, never inside a directive, `attr.part` does not compile. The state of an inner element is exposed this way (`<button part="tab" part.selected="{ i === current() }">`, styled `::part(tab selected)`), since `::part()` takes no attribute selector after it.
- `exportparts="inner, inner: outer"` on a component element forwards the parts of that component as parts of the one holding it (renamed with `:`): `::part()` reaches only one level. Written `attr.exportparts`, or in upper case, it is the same attribute. The editor completes the names and warns on a name the component does not expose (its parts are read from its template, or the manifest of its library; unknown when the template computes `part`/`exportparts` or renders a template it is given).
- `class`, `style` and `part` are merged key by key (a class, a property, a part) among all the sources writing them: the template rendering the element, its directives (host directives first, in declaration order, then the template ones in order of appearance; the later wins) and the component (`@HostAttribute`). Per key the strongest source with an opinion wins: template > directives > component, and within each level a key bound alone (`class.x`, `style.x`) > the string (`class="…"`, `style="…"`, `class="{expr}"`). `null`/`undefined` mean no opinion (the key falls back to the level below); for classes `false`/`0`/`''` is an opinion (absent, beats lower levels). A shorthand and its longhand (`margin` and `margin-top`) follow the same precedence, side by side, whichever changes. Only changed keys are written (`classList`, `style.setProperty`), never the whole attribute; keys written by other code are never touched. No `[class]`/`[style]` object bindings: bind the string with `class="{`a ${b()}`}"`.
- `attr.name="…"` / `attr.name="{ expr }"` always writes the attribute `name` of the element, never an input: on a component with an input `title`, `title="{ x }"` sets the input and `attr.title="tip"` the native attribute (the input keeps its value). Static, bound and inside conditional bindings; on a native element `attr.x` is the same as `x`. Errors: `attr.class`, `attr.style`, `attr.` in the parentheses of a directive or in `[(…)]`, and the same attribute twice on an element (`x` and `attr.x` count as one when `x` is not an input).
- Every other attribute is merged as a whole among its sources, with the precedence of `class`/`style`: the template (`attr.x`, or `x` when not an input) > the directives (host directives in declaration order, then the template ones; the later wins) > the component's `@HostAttribute`, whatever the order they write in. `null`/`undefined` are no opinion (the level below wins; with none, the attribute is removed only if the runtime wrote it); `false` is a value (removes the attribute, `"false"` on `aria-*`/enumerated). A source going away (branch deselected, directive destroyed, component destroyed) gives back the value below. The server writes the final value; hydration rewrites nothing. An attribute written by one source has no state.
- On native elements a binding calls `setAttribute`: the value becomes a string (an object becomes `[object Object]`; an object or a list given to `class`, `style` or `part` is an error: `class.name`, `style.name`, `part.name`, or `@@class` and `@@style`), `null` and `undefined` remove the attribute unless a directive or the component writes it (the server leaves it out), and a boolean adds the attribute empty (`true`) or removes it (`false`), so `disabled="{ busy() }"` works; on `aria-*` and enumerated attributes (`draggable`, `spellcheck`, `contenteditable`, `writingsuggestions`) a boolean is written as `"true"`/`"false"`, as `@HostAttribute` does. A static value is a string: `checked="false"` is still checked. `value`/`checked` attributes are only the initial state once the user interacts: write the DOM property from code (a directive or a query). `muted` on a `<video>` or an `<audio>` counts only when the element is created, as in HTML (`<video autoplay muted>` starts): a binding changing later writes the attribute and leaves the sound as it is, and so does the `@HostAttribute('muted')` of a directive, applied to the element already created; set `element.muted` from code.
- Static values are type-checked as their string literal (`size="big"` as `'big'`): a numeric input needs `count="{ 3 }"`, not `count="3"`.
- `[(value)]="target"` binds a model of a component or of a directive (an input `value` with an event `valueChange`: `@Model`, or `@Property` + `@Event` so named; aliased models by their alias) to a writable signal of the template: a member (`count`), a variable of the template or a property of one (`item.quantity`, `form.name`, `rows[0].count`), holding a `signal()` or a model of the component. It is exactly `value="{target()}" (valueChange)="target.set($event.detail)"`: no braces, no call, no optional chaining. It goes with the attributes in the order of the tag, works in conditional bindings and in the parentheses of a directive, counts as binding a required input, and cannot be combined with `value="…"` on the same element. Not on native elements: write the DOM property from a directive (patterns.md, Forms).
- Every binding follows the signals it reads while it runs, wherever they are read (a signal or computed member, an input, a query, a method, a getter, a function of another module or of a compiled package): it runs again when one of them changes, in attributes as in text, `@if`, `@for` and `@switch`, and follows what its last run read (a signal behind a condition only while the condition leads to it). A binding reading no signal is set once and creates no effect. A binding reading the variables of the template (`@for` items, `$index`, `@let`, template parameters) runs again when its scope changes them.
- Listeners call exactly one method of the component, of one of its members (`cart.clear()`, `count.set(0)`), of an element ref (`dialog.showModal()`) or of what other calls return (`dialog()?.close()`, `cart().items[0]?.remove(1)`, run when the event fires too), and end with it: `fn(); save()` and `select?.(1)` are errors (`cart?.clear()` is not). Arguments are expressions: literals (`'a'`, `1`, `true`, `null`), `$event` (in any position) and its properties (`$event.key`; `$event.target` is `EventTarget | null`, so read a field through an element ref instead, or pass `$event.target as HTMLInputElement`), members, called, and their properties, the variables of the template and their properties (`item.id`, `$index`), read when the event fires, element refs and their properties (`field.value`), a signal without the call (passes the signal itself), calls and operators (`format(item.id)`, `count() + 1`). No assignments, arrow functions or several statements: put the logic in the method.
- A listener takes no options of `addEventListener` (no `(wheel.passive)`, no `(load.capture)`): `@HostListener('wheel', { passive: true })` does, in a directive put on the element too.
- Key events, as in Angular: `(keydown.<key>)` and `(keyup.<key>)` call the method only for that key: `(keydown.enter)`, `(keyup.escape)` (`esc` works too), `(keydown.space)` and `(keydown.dot)` for `' '` and `'.'`, any other `event.key` in lowercase (`(keydown.a)`, `(keydown.arrowup)`). The modifiers `alt`, `control`, `meta`, `shift` go before the key, in any order (`(keydown.control.shift.z)`), and must match exactly: `(keydown.enter)` does not fire on Ctrl+Enter, a modifier that is the key itself is ignored (`(keydown.shift)`, `(keydown.code.shiftleft)`). `code` matches `event.code` instead, the place of the key whatever the layout (`(keydown.code.keya)`, `(keydown.alt.code.digit1)`). The name is read in lowercase (`keydown.Enter` works). Only `keydown.*`/`keyup.*` are key events: any other dotted name is an event with that name, and a key event wins over an `@Event` named like it. `$event` is the `KeyboardEvent`. A `keydown` the input method takes (the Enter confirming a word in Japanese, `keyCode` 229) calls no key event: send on `(keydown.enter)`, never `(keyup.enter)`, and never test `isComposing` by hand. A modifier that does not exist (`ctrl`, write `control`), a missing key (`keydown.`) or a part named twice is a compile error on the name.
- Key events of one element on the same event making the same call, with no other listener of that event between them (`(keydown.enter)="save()" (keydown.control.s)="save()"`) share one listener, which tests both keys: as many as you need cost what one listener costs. Different calls stay separate listeners, called in the order written.
- No `.prevent`/`.stop` modifiers: call `$event.preventDefault()`/`stopPropagation()` in the method (pass `$event`); nor `.once`/`.passive`/`.capture`: `@HostListener('wheel', { passive: true })` in the class. `(click.stop)` is a warning and never fires.
- On a component tag, an event it does not declare with `@Event` is a native event of its element (`(click)`), typed through `HTMLElementEventMap`; only composed native events leave its shadow root. An output named like one of those (`input`) does not replace it: the component calls `stopPropagation()` on the native event, or the listeners receive both.
- Any element can listen to an event its map does not declare, e.g. a custom event bubbling up from a child (`<div (bubbling)="onBubbling($event as CustomEvent<string>)">`): `$event` is an `Event`, and the build and the editor warn about the name, since it may be misspelled, without failing. `"strictEvents": false` in `xaendar.json` (or in an entry of `libs`) turns the warning off. The elements of `customElements` never get it.
- `$event` is typed by the event name (`MouseEvent` for `click`, the `CustomEvent<T>` of an `Output<T>`). An `Output` without a type argument gives a `CustomEvent<null>`.

### Customized built-in elements

```html
@import { CopyButtonComponent } from './copy-button/copy-button.xd.component.ts'

<!-- The tag the component extends, its selector as is: inputs, events and native attributes as on any component -->
<button is="copy-button" text="{ code() }" type="button" (copied)="notify()">Copy</button>
```

- `is` is a static custom element name on a native HTML element: it decides the class of the element when it is created, so it is never bound (`is="{ x }"`), written by a conditional binding, written with `attr.is`, or put on a custom element or an SVG/MathML element.
- The tag must be the one the component declares in `extends`, and a customized built-in element is never written by its selector (`<copy-button>`), nor an autonomous one with `is`: the type-check reports both.
- The children of the tag are its content, as on the native element; a component whose tag accepts a shadow root (`div`, `section`…) and declares a template shows them through its `<slot>`.

## Messages: `i18n`

```html
<h1 i18n="greeting|The title of the home page@@home.title">Hello, { user.name }!</h1>
<button i18n.title="The close button" title="Close" type="button">Close</button>
<p i18n>Read the <a href="/terms">terms</a> before you continue.</p>
```

The attributes `i18n` and `i18n.<attribute>` mark a translatable message, when `@xaendar/i18n` is installed in the project: the package provides a compiler extension, found in its dependencies, that reads them, and the compiler itself knows nothing of them (without the package `i18n` is an ordinary attribute, an input a component may name so, and none of the rules below applies). They are not attributes of the DOM: nothing is written for them yet (the compiled code and the server HTML are those of the template without them), the extension only validates them and can extract the messages they mark (`extractMessages` of `@xaendar/i18n/compiler`); the translation itself comes with the next steps of the roadmap. `i18n` is reserved on every element, components included, and is written in lower case.

- `i18n` marks the content of the element as one message; `i18n.title` marks the value of the attribute `title` (written as `title` or `attr.title`) of the same element: a static text, or a template literal with values, ``title="{ `Remove ${ name() }` }"``, each a placeholder (`null` and `undefined` an empty text), but not for a URL (`href`, `src`), which must be static. Both can be on one element, each once; `i18n` and `i18n.x` are written without a value (`<h1 i18n>`) or with the value `meaning|description@@id`, each part optional: the text after the last `@@` is the id (letters, digits, `_`, `.`, `:`, `-`), before it the text up to the first `|` is the meaning and the rest the description for the translators (without `|`, all of it is the description). Parts are trimmed. The id is the one given, else a hash of the text and the meaning (the description never enters it): the same text with another meaning is another message.
- The message is the text of the template with its whitespace collapsed to single spaces and trimmed, but for the one in a `<pre>` or a `<textarea>`, kept as written; a translation is rendered as the catalog writes it, its whitespace included. An interpolation is a placeholder named after its expression (`{ user.name }` is `{user_name}`, `{ a.b().c }` is `{a_b_c}`, `{ formatCurrency(paid, 'EUR') }` is `{paid}`, after its first argument, `{ name() ?? 'guest' }` is `{name}`, an expression giving no name, `{ total() * 2 }`, is `{INTERPOLATION}`, `{INTERPOLATION_1}`…; the same expression is one placeholder), and an element nested in the text a pair of placeholders, `<1>…</1>` (`<1/>` when it holds nothing), numbered in the order they open: a translation can move them, not change them.
- What an `i18n` element may hold: at least one text with a character other than whitespace, and only text, interpolations and elements; the elements nested in it carry no `i18n` and no structural directive (`*name`, or a conditional binding applying one); their attributes may be marked, each a message of its own (`<label i18n>Name <input i18n.placeholder placeholder="Ann" /></label>`). A block (`@if`, `@for`, `@switch`…), `@let`, `@render` or `<template>` inside is an error: mark the content of each branch apart (`@if (done()) { <span i18n>Done</span> }`).
- Compile errors, all on the attribute: `i18n` written twice on an element (or the same `i18n.x`), bound to an expression (`i18n="{ x }"`), written by a conditional binding (`<h1 @if (a()) { i18n }>`), on a `<template>` of any kind, with an id holding other characters, in upper case (`I18N`, `I18n.title`), `i18n.` with no name, `i18n.x` when the element writes no attribute `x` with a text (a static value, or a template literal with words and values: `'Remove ' + name()` is an error), and `i18n` on an element with no text.

## Plurals and selects: `@plural`, `@select`

```html
@plural (cart.count()) {
  @case (0) { Your cart is empty }
  @one { One item in your cart }
  @other { { cart.count() } items in your cart, <b>{ cart.total() }</b> in total }
}
@plural (n(), 'cart items|shown in the header@@cart.header') { @one { … } @other { … } }
@select (user.gender()) { @case ('female') { She } @case ('male') { He } @other { They } }
```

Only when `@xaendar/i18n` is installed (its compiler extension adds the blocks; without it `@plural` is an "Unknown flow-control keyword"). Each block is ONE message, its branches the forms of the text, in the format of the catalogs (ICU MessageFormat, see `api/i18n.md`); the branches are written between the braces, as the cases of a `@switch`, in any order.

- The first parameter is the value it selects on, an expression: a number for `@plural`, a text for `@select`, either `null` or `undefined` (`number | null | undefined`, `string | null | undefined`, a TypeScript error on the expression otherwise; a `@case` of a text no value of a union of texts can be is an error too). The optional second is a static text between quotes in the syntax of `i18n` (`meaning|description@@id`); a third is an error.
- `@plural`: `@case (0)` any number of times (an integer or a decimal written as it is, no sign, no duplicate), `@zero @one @two @few @many` (the plural categories of the locale) once each, and `@other` required. `@select`: `@case ('key')` any number of times (a text of letters, digits, `_` and `-`, no duplicate) and `@other` required; the category keywords are errors in it.
- Rendering, in the browser and on the server alike: `null` and `undefined` render nothing (a `@select` too). A `@plural` renders the first `@case` whose number is strictly equal to the value, else the branch of the category the locale gives the number (`pluralCategory` of `@xaendar/i18n`, which reads the `locale` signal: `setLocale` selects again) if the block writes that category, else `@other`. A `@select` renders the `@case` whose key is strictly equal to the value, else `@other`. The block selects again when the signals it reads change, and a branch that stays selected keeps its DOM. The server writes the same markers as a `@switch` and the browser adopts them when it hydrates.
- A branch is a message: text, interpolations and elements, the elements unmarked and with no structural directive; no `@if`/`@for`/`@switch`…, `@let`, `@render`, `<template>`, no `i18n` element, no other `@plural` or `@select` (write the condition around the block). An empty branch is allowed. The whitespace around the text of a branch is trimmed. A `@plural` or a `@select` is not allowed inside an element marked with `i18n` either.
- The message of the block is one ICU text: `{cart_count, plural, =0 {Your cart is empty} one {One item in your cart} other {{cart_count} items in your cart, <1>{cart_total}</1> in total}}`, whatever the order written: the cases as written, then zero, one, two, few, many, other. The id is the `@@id` of the second parameter, else a hash of the meaning and the text.

## Element refs

```html
<button (click)="field.focus()">Focus</button>  <!-- a handler can use a ref declared after it -->
<label>Name <input #field /></label>            <!-- field: HTMLInputElement, visible in the whole scope -->
<p>{ field.placeholder }</p>                   <!-- other expressions only after the element -->
<ex-counter #counter />                         <!-- a component: the instance of its class -->
<button (click)="counter.reset()">Reset</button>
```

- `#name`, an element ref (or ref), names the element, as the first item of its tag. Not to be confused with the template variables, declared with `@let`. Its type is the DOM interface of the tag (the SVG or MathML one inside `<svg>`/`<math>`), or the class of an imported component, instantiated when it is generic. It is not a signal: reading a DOM property through it is not reactive.
- It is visible in the whole of its scope, inside other elements too: the template, an `@if`/`@switch` branch, a `@for` row (one per row), or the content of an element a structural directive is applied to. Only event handlers and the content, `@loading` and `@error` of a `@defer` (rendered once the template is) can read it before its element; any other expression reading it before is a build error.
- One per element, without a value, never inside a conditional binding or a directive, never on an element with a structural directive. Not readable by the `track` of a `@for`. `root`, `$event`, `__*` and `$$*` are reserved.

## Templates

```html
@import { Row } from './row.ts'

@render row(rows()[0], 0)                        <!-- before the declaration too -->
@for (item of rows(); track item.id) {
  @render row(item, $index)                  <!-- arguments checked like a call -->
}

<template row(row: Row, index: number)>         <!-- renders nothing where declared -->
  <li>{ index + 1 }. { row.name }</li>       <!-- parameters are values -->
</template>
```

- `<template name(params)>` declares a template: only `name(…)` on the tag (plus static attributes for a content template, below), parentheses also without parameters. Each parameter needs a type (imported types too) or a default value typing it: `name?: Type`, `name: Type = value`, `name = value`, only after the required ones; a template given as content to a component leaves the types out (below). The default applies, as in JS, to an argument left out or `undefined` (`null` stays; the type-check accepts an argument that may be `undefined` there, as for an optional parameter), reads like JS (content names, earlier parameters) and is computed again when what it reads changes, while the argument is `undefined`: an argument with a value replaces it, one turning `undefined` again brings it back. No rest or destructuring.
- `@render name(args)` renders a new instance wherever content goes. A changed argument updates only the nodes reading its parameter. No spread arguments.
- Visible in the whole of its scope, like an element ref. The content reads the names of its declaration (closure, `@for` items included), not of the `@render`: pass them as arguments. Recursion works.
- Content created in the namespace of the declaration: a `@render` in another namespace is an error. An element ref the content reads must come before every `@render`.

### Passing a template to a component

```html
<!-- the parent: a template as content, and one as the value of an input -->
<user-list users="{users()}" emptyTemplate="{nothing}">
  <template row(user: User)>
    <b>{ user.name }</b> { greeting() }      <!-- reads the parent, where it is declared -->
  </template>
</user-list>
<template nothing()>
  <em>Nobody</em>
</template>

<!-- user-list: @render calls an expression giving a TemplateRef, then the arguments -->
@for (user of users(); track user.id) {
  <li>@render row()(user)</li>
}
@if (!users().length) {
  @render emptyTemplate()()
}
```

```ts
@Query.contentTemplate<[user: User]>('row')               // or @Query.contentTemplateRequired
public accessor row!: QuerySignal<TemplateRef<[user: User]> | null>;
@Property<InputSignal<TemplateRef<[]> | null>>(null)
public accessor emptyTemplate!: InputSignal<TemplateRef<[]> | null>;
```

- A template read in an expression (`emptyTemplate="{nothing}"`) is a `TemplateRef` (from `@xaendar/core`), typed with its parameters as a labeled tuple; one declared among the children of a component's element is passed as content, read by `@Query.contentTemplate('name')`. Its content reads the scope and the component declaring it, wherever it is rendered (as `ngTemplateOutlet`).
- `@render expression(args)`: a name that is not a template declared in scope is read as an expression (a member, a `@let`), and any chain (`row()`, `templates.row`, `pick(kind)`) followed by the arguments works: `@render row()(item)` reads the query, then passes `item`. `null`/`undefined` renders nothing; a different template replaces the instance. The type-check checks the arguments against `TemplateRef<Params>`.
- The instance belongs to the component rendering it (inside its shadow root, with its styles). Not allowed: content templates on an element a structural directive is applied to (wrap it), and on an interactive component a static one renders (an island).
- Content templates are checked against the component's queries: a name it does not read, a missing `contentTemplateRequired` one, two templates for a one-template query are errors, and the parameters must accept the arguments of the `TemplateRef` (the error is on the template's name). So write parameters without type there: `<template row(user)>` takes `User`, and a generic component types it from its inputs (`<ex-table-view rows="{orders()}"><template column(order)>` gives `Order`). A parameter without type anywhere else (input value, `@render` by name) is an error. Components of other libraries without metadata are not checked.

### Several templates under one name

```html
<ex-table-view rows="{orders()}">
  <template column(order) header="Order">#{ order.id }</template>
  <template column(order) header="Total" align="end">{ order.total }</template>
</ex-table-view>

<!-- ex-table-view -->
<tr>@for (column of columns(); track $index) { <th>{ column.attributes.header }</th> }</tr>
@for (row of rows(); track row.id) {
  <tr>@for (column of columns(); track $index) { <td>@render column.template(row)</td> }</tr>
}
```

```ts
@Query.contentTemplateAll<[row: Row]>('column')
public accessor columns!: QuerySignal<readonly ContentTemplate<[row: Row]>[]>;
```

- `@Query.contentTemplateAll` holds every template of the name, in written order, frozen, `[]` when none: `ContentTemplate` = `{ template, attributes }`. Only it accepts a repeated name and reads attributes.
- Attributes on a content `<template>` are static only (`''` when bare) and named as written, in any case (`header` and `Header` are two keys of `attributes`); bindings are errors, and so are attributes on a template not given as content, or read by `contentTemplate`/`contentTemplateRequired`.
- A name several templates of one scope share (columns, or `row` of two components) is read only by the components: `@render column()` or `{column}` in that scope is an error.

### Standard `<template>` elements

```html
<template #row id="row" title="{ title() }">   <!-- no name(…): a real HTMLTemplateElement -->
  <li class="row">New row</li>                <!-- static content, in .content, cloned by code -->
</template>
```

- A `<template>` without `name(…)` is the HTML element: attributes (bound too), class bindings and a ref are allowed; its content is static HTML (elements with static attributes, texts). Interpolations, events, refs, directives, blocks and `<template name()>` in the content are compile errors; `shadowrootmode` and the other `shadowroot*` attributes are rejected. Clone it with `template.content.cloneNode(true)`. The server writes it as is, the browser adopts it.

## @let

```html
@let address = user().address;                   <!-- reads a signal: computed again when it changes -->
@let country = defaults.country;                 <!-- reads no signal: computed once -->
<p>{ address.street }, { address.city }, { country }</p>
```

- `@let name = value;`, also called a template variable, goes wherever content goes, with the `;` required; the value may span lines. Use it to name a part of a signal read several times (`@let address = user().address;`), not for computations, which stay in the class.
- A value, read as `name`, typed by its value, never assigned; calling it is a compile error, unless the value is a function. Computed when the render reaches it, again when a signal it read changes or when its scope changes a variable it reads (a reused `@for` row, a template parameter), otherwise once; what reads it is updated only when the value changes.
- Scope like an element ref: visible in the whole scope, but only event handlers and the content of a `@defer` read it before its `;`, and a template reading it must be rendered after it. Not readable by the `track` of a `@for`. Same reserved names.

## Control flow

```html
@if (items().length > 10) {
  <p>Many</p>
} @else if (items().length > 0) {
  <p>A few</p>
} @else {
  <p>None</p>
}

@for (item of items(); track item.id) {
  <li>{ $index + 1 } of { $count }. { item.name } { $first ? '(first)' : '' }</li>
} @empty {                                               <!-- while there are no items -->
  <li>Nothing yet</li>
}
@for (entry of scores(); track entry[0]) {               <!-- any iterable: Map entries, Set values -->
  <li>{ entry[0] }: { entry[1] }</li>
}
@for (row of rows(); track row.id; index = $index) {  <!-- alias, another name of $index -->
  …
}
@for (5) {                                               <!-- a number of times -->
  <span>★</span>
}
@for (step of count(); track step) {                   <!-- 0 … count() - 1 -->
  <span>{ step }</span>
}

@switch (status()) {
  @case ('draft')
  @case ('review') {
    <p>In progress</p>
  }
  @case ('done') {
    <p>Done</p>
  }
  @default {
    <p>Unknown</p>
  }
}

@switch (state()) {                                      <!-- state(): 'idle' | 'error' -->
  @case ('idle') { … }
  @case ('error') { … }
  @default never;                                        <!-- exhaustive: no block, renders nothing -->
}

@hydrate (visible, when ready()) {                       <!-- load, idle, timer(2s), visible, interaction, hover, never, when expr; none: idle -->
  <app-reviews />
}

@client {                                                <!-- only the browser renders it -->
  <app-notify-button />
} @placeholder {                                         <!-- optional: the server renders it instead -->
  <p>Loading…</p>
}

@try {                                                   <!-- its first render only -->
  <p>{ settings().theme.name }</p>
} @catch (error) {                                       <!-- or @catch { … }; error is a value, unknown -->
  <p>{ error instanceof Error ? error.message : 'Error' }</p>
}

@await (user, posts) {                                   <!-- resource()s: each read without undefined -->
  <h2>{ user().name }</h2>
} @loading {                                             <!-- optional: one loads, or reloads without value -->
  <p>Loading…</p>
} @error (error) {                                       <!-- optional: the error of the first one failing, unknown -->
  <p>{ error instanceof Error ? error.message : 'Not available' }</p>
}

@defer (interaction, prefetch hover) {                   <!-- load, idle(2s), timer(2s), visible, interaction, hover(ref), when expr; none: idle -->
  <app-comments />                                       <!-- its components load in a chunk of their own -->
} @placeholder (minimum 500ms) {                         <!-- optional: until a trigger fires; SSR renders it -->
  <button (click)="track()">Show comments</button>
} @loading (after 100ms, minimum 1s) {                   <!-- optional: while the modules load -->
  <p>Loading…</p>
} @error (error) {                                       <!-- optional: the modules failed to load -->
  <p>Comments are not available.</p>
}
```

- A space is required between the keyword and its parenthesis: `@if (x)`, never `@if(x)`. There is no `as` on `@if`: read the value again inside the block.
- `@hydrate (triggers) { … }` delays the hydration of content the server rendered until the first trigger fires (comma-separated: `load`, `idle`, `idle(2s)` at the latest after the time, `timer(500ms)`, `visible`, `visible({ rootMargin: '200px' })`, `interaction`, `hover` (pointer over it, or focus entering it), `when <expression>`; `never`, alone, leaves it as the HTML of the server for good; without parentheses, `@hydrate { … }`, it waits for `idle`), loading first the modules of the components and directives only the content renders, which the build splits into chunks of their own. A trigger after `prefetch` (`@hydrate (interaction, prefetch idle)`) loads those modules without hydrating. Its triggers take no element ref: they watch the content. Meanwhile the events are recorded, then replayed; the components inside hydrate with it, whatever their `@WebComponent({ ssr: { hydrate } })`. In a page rendered in the browser it is as if it were not there: the triggers do not count, and the content renders once its modules are loaded. The content is a scope of its own.
- `@client { … }` leaves its content out of the rendering on the server: the server writes only its markers and the `@placeholder { … }` following it, if any, and the browser creates the content while the component hydrates, in place of the placeholder, without warnings (`afterRender` and the queries find it). In the content of a `@hydrate`, or in a component with a `hydrate` trigger, the placeholder stays until the trigger fires. In a page rendered in the browser the content renders at once, the placeholder never. The content and the placeholder are scopes of their own. `@placeholder` comes right after the `}` of a `@client`, once, and holds no listener (a compile error): the browser removes it without running its code. `@client` does not split chunks. On the server the template does not import the modules of the components and directives only the content renders.
- `@try { … } @catch (error) { … }` works as `try`/`catch` in JavaScript: when the content throws while it is first rendered (its expressions, `@let`, `@render`, directives, nested blocks, and the components it renders: their constructor, `onInit`, first render and `afterRender`), what it rendered is removed, its components with it, and the `@catch` renders in its place. `error` is a value (`{ error }`, not a signal), typed `unknown` with `strict`: narrow it (`error instanceof Error ? error.message : …`). The name is optional (`@catch { … }`), `@catch` must follow the `}` of its `@try` (a `@try` without it is a compile error), and there is no `@finally`. Not caught: an update throwing after the first render (it goes to the console), event handlers, promises, a component inserted by code (`appendChild` in `onInit`), and the errors of the `@catch` itself (they reach an outer `@try`). In a page rendered on the server, a constructor throwing only in the browser is not caught either: the browser constructs the components when their class is defined, before the template runs; a component of the content the server renders once its `resource()`s settle stays inside the `@try`, which catches its template (not one already rendered later, after an asynchronous structural directive or a provider waited for). The `@catch` stays until a block holding the `@try` creates it again (an `@if`, a new `@for` item). With SSR the browser runs the block again: a `@catch` the server rendered is removed and the content rendered from scratch, and content the server rendered that throws in the browser is replaced by the `@catch` with a warning.
- `@await (a, b) { … } @loading { … } @error (error) { … }` shows data of `resource()`s (expressions giving a resource, not called: `user`, `store.posts`): `@error` when one is in `'error'` (with the error of the first such resource), else `@loading` when one is `'loading'` or `'reloading'` without a value, else the content when every one `hasValue()` (an `'idle'` one holding its `defaultValue` too), else nothing (a value `undefined`: `'idle'` without `defaultValue`). In the content each resource is narrowed through `hasValue()`: `user().name` needs no `?.` (outside the block it is possibly `undefined` again; a `<template>` declared in the content reads a resource listed by its name narrowed, one reached through a member, `store.user`, not); an expression that is not a resource is a type error (`does not satisfy the expected type`). `@loading` and `@error` are optional, once each, in any order; `@loading` takes no parameters; the name of `@error` is optional, its value `unknown`. A `reload()` keeps the content (`'reloading'` with a value: read `isLoading()` there to show the refresh); new params show `@loading` again, unless the resource has `keepValue: true`. Without `@error` an error shows nothing and is reported (as an uncaught error, the `error` event of `window`) each time the block starts showing it, thrown again in a microtask, never by the render: a `@try` around it does not catch it. With SSR the server renders the branch the component's resources select (a resource with `owner: null` stays `'idle'` there: nothing, or its `defaultValue`); the browser adopts it, a resource with a `key` taking the transferred value or error, one without loading again (its `@loading` with a warning). With `stream: true` on a resource and `renderToStream()`, the server sends the `@loading` with the page and the content later. A branch changing the params of its resources at each render stops after 16 renders with an error. Each branch reading names (the `@error` variable) is a scope of its own.
- `@defer (triggers) { … }` renders its content once the first trigger fires (the triggers of `@hydrate` but `never`; without parentheses, `@defer { … }`, it waits for `idle`), loading first the modules of the components and directives only the content renders, split into chunks of their own. It works in any project, with or without SSR. `visible`, `interaction` and `hover` watch the element an element ref names (`hover(more)`, `visible(frame, { rootMargin: '300px' })`, the options of the `IntersectionObserver` but `root`, as an object literal, also alone), read once the template holding the block is rendered (the element can follow the block). A trigger after `prefetch` (`@defer (interaction, prefetch hover)`, `prefetch when expr`) loads the modules without rendering the content, which then waits for the same load. Each block following it is optional, written once, in any order: `@placeholder { … }` until a trigger fires (its listeners work: `visible`, `interaction` and `hover` without an element ref watch its elements, the new ones when an `@if` or a `@for` in it replaces them, so with those triggers a `@placeholder` holding an element is required, a compile error otherwise; `interaction` fires in a task of its own once the user used one of them, by a click, `input`, `change`, `submit`, or Enter or Space on an element giving no `click` for them, never at the focus alone, so a spec awaits a `setTimeout` after its `click()`; `@placeholder (minimum 500ms)` keeps it at least that long), `@loading { … }` while the modules load (never shown when there is nothing to load, nor once a `prefetch` or the same block shown before loaded them; `@loading (after 100ms, minimum 1s)` shows it only once the modules have loaded for `after`, then at least for `minimum`), `@error (error) { … }` when they fail to load (the name is optional, the value `unknown`; without `@error` the error is thrown as an uncaught one, reaching the `error` event of `window`, and the `@placeholder` comes back). Times are a number with `ms` or `s` (milliseconds without a unit). The content renders once: `when` going falsy again keeps it. With SSR the server renders only the `@placeholder`, which the browser adopts. Errors of the content's render are caught by a `@try` inside the `@defer`, not around it (the content renders after the first render); without one, a part throwing halfway leaves none of its nodes, its error uncaught. Each part is a scope of its own.
- `@for` iterates arrays, numbers and any other iterable (`Map` entries `[key, value]`, `Set` values, generators), never a string nor a value that may be one, as `string | string[]` (a type error: `Argument of type 'string' is not assignable to parameter of type 'never'`) nor `null`/`undefined` (the runtime throws). Track a `Map` by its key (`track entry[0]`). Without `track` the item itself is the key, so objects built at each read (a method, `Object.entries(…)`) get new rows at every update: track a key of theirs; a negative number renders nothing. `$count` is the number of the items. `} @empty { … }` right after the block renders while there are no items, reading the enclosing scope, not the loop variables.
- `@switch` compares with `===`; `@case` values are any expressions (literals, members, imported constants such as `Status.Paid`, template variables), several separated by commas; `@default` applies only when no case matches, wherever it is written.
- `@default never;` (no block, last item, never with a `@default` block) makes the type check require the cases to cover every value of the type of the expression (a union of literals, an enum): a missing value is a build and editor error on it, naming the values left out. A `string`, `number` or `any` value always fails: keep a `@default` block there. It renders nothing, like a `@switch` without `@default`, and works in a `@switch` among the bindings of a tag too.
- A value never chooses the tag of an element: an `@switch` with a tag per case, or, for a heading of any level, `<div role="heading" aria-level="{ level() }">`.
- The `@for` item and context variables `$index`, `$first`, `$last`, `$even`, `$odd`, and their aliases, are values: read them without parentheses (`item.id`, `$index`), in `track` too; calling one is a compile error telling to remove the parentheses. A row reused for another item with the same key, or moved, gets the new values in place: only the bindings reading them run again, and an event handler reads them when the event fires. `@if (item.page)` narrows `item.page` inside the block.
- A signal called in the condition of an `@if`, in the expression of an `@switch` or in the first operand of `? :`, `&&`, `||` is narrowed where it is read again, wherever it is: `@if (users.user()) { { users.user().name } }`, `@switch (shape().kind) { @case ('circle') { { shape().radius } } }`, `{ user() ? user().name : '' }`. No `@let`, no `!`, except for one reached through another call (`session().user()`): `@let current = session();`, then `current.user()`. `posts.hasValue()` narrows `posts()` after it, in the same condition or expression too. A method of an object typed `this is …` narrows the object each time it is called only if its name starts with `is` or `has`: name it so.
- A row reused for a new item with the same key shows the new item and keeps its DOM state (typed text, focus): with `track $index` that state stays at its position, and the build warns when the rows hold a field. Track a stable id when rows hold state; `track ($index)`, between parentheses, silences the warning for items that never move.
- A row moved keeps its components as they are in every browser (no hook runs). The row holding the focus stays and the others move around it. Safari has no `moveBefore`: the rows it moves lose the scroll of their inner elements, an open popover, a running CSS animation or transition, and an `<iframe>` in them loads again.
- Write control-flow blocks on multiple lines, one block per line, with the content indented.

## Conditional bindings

```html
<!-- Inside a tag: attributes, inputs, listeners and directives present while a condition holds -->
<button
  @if (locked()) {
    disabled
    title="Locked"
  } @else {
    title="Edit"
    (click)="edit()"
  }
  @switch (size()) {
    @case ('large') {
      data-size="large"
    }
  }
>
  Edit
</button>
```

A `@Property.required` input must be bound in every branch, an `@else` or `@default` included, or in every `@case` of a `@switch` ending with `@default never;`. By convention, a block sits in the position of the first group it holds (directives, attributes, events), and a condition and its negation share one `@if`/`@else` block (see the template conventions in SKILL.md).

## Directives

```html
@import { TintDirective } from './tint.directive.ts'
@import { VisibleWhenDirective } from './visible-when.directive.ts'

<!-- Custom directive: acts on the element -->
<p @@exTint(color="{ color() }" (painted)="log($event)")>…</p>

<!-- Structural directive: decides whether the element exists; AND between several -->
<p *exVisibleWhen(condition="{shown()}")>…</p>

<!-- Applied conditionally -->
<p
  @if (highlighted()) {
    @@exTint(color="#fde68a")
  }
>…</p>
```

- The inputs and listeners of a directive go between the parentheses after its selector; without them the parentheses can be left out (`<ex-button @@exSubmit />`). Several directives of both kinds can share an element.
- A directive whose class has type parameters (`class List<Item, Key = string>`) takes its type arguments right after the selector: `@@exList<Row, number>(items="{ rows() }")`, `*exEach<Row>(…)`. They follow the order of the type parameters. As in a TypeScript call, type parameters are either all given or all inferred: without type arguments they are inferred from the values bound to the inputs, in the branches of a conditional binding too (`items="{ rows() }"` gives `Item` the type of the rows), then take their default type (`Key = string`), or `any`; a static value gives a `const` type parameter its literal (`class Link<const To extends string>`, `to="/docs"` gives `To` the type `'/docs'`), any other one `string`; with type arguments nothing is inferred, the ones left out take their default type and leaving out one without a default is an error. The constraint of a type parameter is checked on its argument or on the inferred type. They are only for the type-check, with no effect at runtime. More arguments than type parameters, or arguments on a directive that is not generic, is an error.
- A component whose class has type parameters (`class Picker<Item, Key = string>`) takes its type arguments between parentheses right after the tag name, with no space: `<ex-picker(Row, number) items="{ rows() }">` (the closing tag stays `</ex-picker>`). They work exactly like the ones of a directive: without them the type parameters are inferred from the values bound to the inputs (a `const` one, or one with a constraint as `Key extends keyof Item`, getting the literal of a static value), but for the static value of an `@Attribute` input, which the component converts (`page="3"` infers nothing), with them nothing is inferred and the ones left out take their default type; the constraint is checked on the argument (reported on the type arguments) or on the inferred type (reported on the tag name). Type arguments on a component that is not generic, more than its type parameters, or on a native element or a custom element of another library, are an error.
- A directive can be applied once per element, and cannot be applied in the template of an element that already declares it as a host directive.

## Imports

```html
<!-- Every component and directive a template uses, and every value or type of a module it reads, is imported by it -->
@import { CardComponent } from './card/card.xd.component.ts'
@import { AvatarComponent, BadgeComponent } from '../people.xd.component'
@import { TintDirective } from '../../directives/tint.directive.ts'
@import { formatPrice, Currency, quantity } from '../cart.ts'
@import { format as formatDate, default as shout, * as utils } from '../utils.ts'
@import lazy { ReportComponent } from './report/report.xd.component.ts'
```

- The module of the template imports the modules of its `@import`s, which defines the components and directives it uses before it renders. `@import lazy` only type-checks: something else loads the module (`import()`); a tag rendered before its class is defined shows nothing until then, and keeps the bindings set meanwhile in the properties of its element, which its inputs read once it is defined. A directive whose module is never loaded throws `No directive registered for selector`.
- A relative path is resolved against the template (extension optional, except `.mts`, also written `.mjs`; a folder means its `index.ts`). Any other path, the name of a package (`@scope/pkg`, through the `exports` of its `package.json`) or an alias of the `paths` of `tsconfig.json`, is resolved as the TypeScript files of the project resolve it; the generated code imports a package by its name, so the bundler shares one instance with the application. The imports come first in the template.
- Components and directives can be imported through a barrel (`@import { CardComponent } from './ui/index.ts'`, the barrel holding `export * from './card/card.xd.component'`, `export { Card as Tile } from './card'` or a class imported and exported again): the template reads each one from the file declaring it, and loads only that file, not the barrel, also in a `@defer` or a `@hydrate`.
- The components and directives of a library built by `xd build` are imported from its package like local ones (`@import { CardComponent } from '@acme/ui'`, or by the path of their module, `@acme/ui/card/card.xd.component`): its `xaendar-manifest.json` describes them, the type-check reads its declarations, and the template loads only their modules. The project needs `@xaendar/core` of the same major version as the one compiling the library, not an older one; a later one whose compiled templates have another shape refuses it (`was compiled by Xaendar …`) until the library is built again. The components and directives of any other package compiled to JavaScript cannot be imported: its `.d.ts` keeps no decorator. Its functions, constants, enums, classes and types can; the components of a package publishing its TypeScript sources, of the same monorepo, or reached through an alias, are imported like local ones.
- Any export can be imported: functions, constants, enums, classes, module signals, types, interfaces; `default as name` for the default export, `* as name` for the whole module. The expressions read them by their local name, like members: `{ formatPrice(price, Currency.Euro) }`, `@if (value instanceof Shape)`, `(click)="addItem()"`; a type can be a type argument (`<ex-list(Row)>`). Only the names the expressions read are imported at runtime, so a type costs nothing.
- A module signal stays reactive (`{ quantity() }`, `value="{quantity()}"`), and so does a binding calling an exported function that reads one, of the project or of a compiled package: the bindings follow the signals they read at runtime.
- Import what belongs to another module: types for the type arguments of generic components and directives, enums and classes for particular conditions (`@if (task.status === Status.Archived)`, `@if (shape() instanceof Circle)`), helpers shared by many templates, the signals of a store. The state of the component and the logic reading or changing it stay in its class (signals, computed signals, methods): never import a function or a constant only because it is possible.
- The variables of the template (`@for` items and aliases) hide an import named like them. Importing a name that is also a member of the component (inherited and DOM ones included, e.g. `title`) is an error: import it `as` another name. `root`, `$event`, `globalThis`, `ReturnType`, `InstanceType` and the names starting with `__` are reserved.
- No `<script>` nor `<style>` anywhere in a template (an `<svg>` and a standard `<template>` included): code goes in the class, styles in `styleUrl`.
- An element only HTML has (`<div>`, `<span>`, `<img>`, `<button>`…) directly in the content of an `<svg>` or a `<math>` is a compile error: write it inside a `<foreignObject>` (with `width` and `height`), or an `<mtext>` in MathML; a text of a drawing is a `<text>`. The `<title>` of an `<svg>` holds text, interpolations and blocks only: an element or a `@render` in it is a compile error.
- An expression bound to an `on*` attribute (`onclick="{ x }"`, `attr.onclick`) or to `srcdoc`, to `sandbox`/`allow`/`allowfullscreen`/`referrerpolicy`/`csp`/`credentialless` of an `<iframe>`, to the `attributeName` of an SVG `<animate>`/`<set>`/`<animateMotion>`/`<animateTransform>` (or its `to`/`from`/`by`/`values` when a static `attributeName`, the ones in the conditional bindings of the tag included, is `href`), to the `http-equiv` of a `<meta>` or to the `content` of a `<meta http-equiv="refresh">` is a type-check error unless `"security": { "rejectUnsafeBindings": false }` in `xaendar.json`: listen with `(click)`, write the attribute statically. The restrictions of an `<iframe>` are refused in a branch of a conditional binding too, with a static value (`<iframe @if (theirs()) { sandbox="" }>`), since the page already loading would not get them: write two frames in an `@if` block; so are, on an element applying directives, the `attributeName` of an `href` and the `http-equiv` of a refresh. The URLs bound to `href`, `src`, `srcset`, `ping`, `action`, `formaction`, `xlink:href`… are checked at run time, on the server too, as `"security": { "urls": "warn" | "remove" | "off" }` asks (default `"remove"`, which leaves the attribute out: `javascript:`, `vbscript:`, non-media `data:`, or an SVG `data:` image outside `src`/`srcset`/`poster` and the `href` of an SVG `<image>`), and the absolute URLs loading a resource (`<iframe src>`, `<embed src>`/`<embed code>`, `<object data>`, `<link href>`, `<base href>`) as `"resourceUrls"` asks (default `"remove"`) unless their origin is in `"trustedOrigins"`; a URL starting with `//` is read as `https:` whatever the page, as on the server, so an `http:` origin (local development) passes only for URLs writing `http://`. `trustUrl(url)` / `trustResourceUrl(url)` of `@xaendar/core` mark a URL the app trusts. Static values and component inputs are never checked. The `security` of the project applies to every component it renders, the ones of its libraries included, compiled or of the workspace: a library declares none (its templates are type-checked with the defaults, its URLs checked at run time as the project asks).
- A component or a directive of a scope the template imports (`@import { legacy } from '../scopes'`, see `createScope`) is written with the name of the scope before its tag or selector: `<legacy:acme-button>…</acme-button>` (or `</legacy:acme-button>`), `@@legacy:tooltip`, `*legacy:guard`. The name is the string given to `createScope`, not the variable; without it the tag or selector is the global one. Type-checked against the class of the scope. Errors: a scope not imported, a name the scope does not hold, two imported scopes with the same name, a native element (`<legacy:div>`).
- Every tag containing a dash must be an imported Xaendar component, or match a pattern of `customElements` in `xaendar.json` (`["sl-*"]`; `xaendarPlugin({ customElements })` with plain Vite). A tag without a dash some browser has and the compiler does not know yet goes there too, which silences the warning on it. Those custom elements of other libraries are used like native elements: bindings write attributes (strings only; set object properties from code), and `$event` is typed through `HTMLElementEventMap`, or `any` for events it does not declare, without warning.

## Expressions

```
Allowed      members and methods of the class, literals, arithmetic and comparisons, && || ?? ?: !, in,
             typeof, instanceof, ?. and optional calls, the non-null assertion x!, indexes, array and object
             literals, spread, template literals and tagged templates (their strings on one line), globals such as Math, JSON and String,
             the variables of @for, $event in listeners, the functions, constants, enums, classes and signals
             imported with @import, a cast closing the whole interpolation or casting an argument of a call
             (x as T)

Forbidden    assignments, new, arrow and function expressions, this, a cast of anything but an argument of a call,
             regular expressions, the comma operator, more than one expression, private and protected members,
             the names of a module that the template doesn't import
```

- An object literal (`{ { id: 1 } }`) is for the inputs and the arguments: written in a text or in an attribute of a native element it is an error, as `[object Object]` would be shown.
- A cast `as Type` closes a whole interpolation (`{ value() as string }`, `label="{name as Label}"`) or casts an argument of a call: of a listener (`(input)="search($event.target as HTMLInputElement)"`, `pick($event as MouseEvent, row as Row)`), of a `@render` (`@render row(item as Row)`), of a call in any expression (`{ format(value() as Date) }`, `as unknown as Date` included). The type is written as is in the type-check (imported types included) and generates no code. Any other cast (`{ (item as Row).id }`, `{ a + (b as number) }`) is an error.
- Members used by the template must be `public`. A module constant, function or signal the template reads is imported (`@import { LIMIT } from './limits.ts'`) rather than copied into a member that only aliases it; what is state of the component stays in its class.
- Signals are read with `()`: a `@Property`, `@Model`, `@Query`, `signal` or `computed` member of the component or of its host directives is a signal, and `@if (loading)` tests an object, always true. The variables of the template and the members holding a plain value are read without parentheses:

  | Identifier | Read as |
  | --- | --- |
  | `@Property`, `@Model`, `@Query.*`, `signal`, `computed` | `x()` |
  | `@for` items, `$index`, `$count`, `@let`, parameters of `<template>` | `x` (calling one is a compile error, unless its value is a function) |
  | a member holding a plain value | `x` |
  | a signal passed as an argument, `[(x)]` | `x`, without the call |

  The compiler reports a signal read without `()` where its type does not fit (a typed input, a text, a style property: `'label' is a signal or a function, …: call it to read its value, label()`), its `length` or `name` (`items.length` is the one of a function: `items().length`) and as the condition of an `@if`, which it makes always true; a `@let` and an input taking any value hold the signal itself.
- A member named like a global (`name`, `location`, `history`), inherited ones included, hides the global in the template, the ones of the element and of `Object` too: `(click)="focus()"` calls the component's `focus()`, not `window.focus()` (same for `scrollTo`, `dispatchEvent`, the `on…` handlers, `toString`). Read the global as `window.location` or `globalThis.location`. A listener never calls a global: `(click)="alert(x)"` is an error, call a method of the component.

## Accessibility

Warnings of the build and the editor, only for what the template alone shows; bound values, components and elements with a directive are never reported, and there is no option. Write:

- `alt="…"` on `<img>`, `<area>` and `<input type="image">` (`alt=""`: decorative), `title` on `<iframe>`;
- a `<button>` inside a clickable `<li>`, `<tr>`, `<div>`; `role="presentation"` on a `<div>` or `<span>` backdrop another control repeats;
- `href` on `<a>`, never `#` nor `javascript:` (`#top` for the top of the page), a `<button>` for an action;
- a text or `aria-label` in a button, a link; a text in a heading; a field in a `<label>`, or `for`;
- `tabindex` `0` or `-1`; names, values and roles ARIA has, with what the role needs (`role="checkbox"` and `aria-checked`, `role="heading"` and `aria-level`).

## What does not exist

| Missing | Instead |
| --- | --- |
| `[prop]="…"` | `prop="{ … }"` |
| `[(ngModel)]`, two-way binding of a native field | `@@fieldValue([(value)]="name")` of `@xaendar/forms` on a native field (api/forms.md); `[(x)]` binds only the models of components and directives |
| `(keydown.enter.prevent)`, `.stop` modifiers | `preventDefault()`/`stopPropagation()` on `$event` in the method; `(keydown.enter)` key events exist |
| `{...attrs}`, `{disabled}` shorthand | each attribute with its name, `disabled="{ disabled() }"` |
| `v-if`, `:title`, `onClick`, `className` (each a warning) | blocks (`@if`, `@for`), `title="{ title() }"`, `(click)="save()"`, the attributes of HTML (`class`, `for`) |
| Pipes | Methods (in text) and computed signals |
| `ng-template` + `ngTemplateOutlet` | `<template name(…)>` + `@render name(…)`; another component receives it as content (`@Query.contentTemplate`) or as an input (`TemplateRef`) and renders it with `@render row()(…)` |
| `ng-content` | `<slot>` / `<slot name="x">` (native shadow DOM slots) |
