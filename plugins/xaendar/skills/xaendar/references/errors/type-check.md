# Template type errors

Messages prefixed `[TypeChecker]`.

## TypeChecker

### `[TypeChecker] foreign-thing selector is not associated to any WebComponent imported in the template, nor declared in customElements`

- **Cause:** A tag with a dash that is neither a Xaendar component imported by the template nor declared in customElements: a missing @import, or a custom element of another library.
- **Fix:** Import the component; declare the tags of other libraries in the customElements of xaendar.json.

### `[TypeChecker] sl-button is both imported as a WebComponent and declared in customElements`

- **Cause:** A tag that is a component imported by the template and also matches a pattern of customElements.
- **Fix:** Narrow the pattern to the tags of the other library, or rename the selector of the component.

### `[TypeChecker] CopyButton is a customized built-in element extending <button>: write it <button is="copy-button">, not <copy-button>`

- **Cause:** A component declaring `extends` written by its selector; the same check reports another tag than the one it extends (`CopyButton extends <button>: write it <button is="copy-button">, not <a is="copy-button">`) and an autonomous component written with `is` (`XCard is an autonomous custom element: write it <x-card>, not <div is="x-card">`).
- **Fix:** Write the tag its `extends` names, with the selector as `is`; an autonomous component by its tag.

### `[Parser] The is attribute of <button> must be a static selector, e.g. is="copy-button": it decides the class of the element when it is created`

- **Cause:** `is` bound (`is="{ x }"`) or without a value; the parser also rejects `is` written by a conditional binding (`cannot be written by a branch`), `attr.is`, `is` on a custom element (`<x-card> is a custom element: is="…" names the customized built-in element a native element is`) and a value that is not a custom element name.
- **Fix:** Write the selector of the component as a static `is` on the native tag; choose between different components with `@if`, not with `is`.

### `[TypeChecker] @@exTint selector is not associated to any Directive imported in the template`

- **Cause:** A directive used without @import.
- **Fix:** Import the directive class in the template.

### `[TypeChecker] x-card is missing the following required properties: ● name`

- **Cause:** A required input not bound.
- **Fix:** Bind it on the tag.

### `[TypeChecker] Required property "name" of <x-card> must always be bound: bind it in every branch of its conditional binding, which an @else, a @default or @default never; closes, or outside of it.`

- **Cause:** A required input bound only in some branches.
- **Fix:** Add an @else or @default branch binding it (or close a @switch whose cases cover every value with @default never;), or bind it outside the condition.

### `[TypeChecker] Binding onclick writes code the browser runs from a value of the application: listen to the click event instead, or set "security": { "rejectUnsafeBindings": false } in xaendar.json to allow it.`

- **Cause:** An expression bound to an event handler attribute (any name starting with on, attr. included), or to srcdoc (`… writes a document the browser runs …`), outside the inputs of a component. The same message family covers `Binding sandbox sets a restriction of the <iframe> …` (sandbox, allow, allowfullscreen, referrerpolicy, csp, credentialless of an <iframe>), `Binding attributeName chooses the attribute the animation writes …` and `Binding to writes into href a value of the application …` (SVG animations), `Binding http-equiv chooses the pragma of the <meta> …` and `Binding content writes the page a refresh of the <meta> goes to …`.
- **Fix:** Listen with (event)="…", load a page with src, or write the attribute statically (choose between elements with @if); allow it in xaendar.json only for a value the application controls.

### `[TypeChecker] sandbox in a conditional binding of an <iframe> restricts only the page it loads next, not the one already loading: write it outside of the binding, or choose between two <iframe> with an @if block, or set "security": { "rejectUnsafeBindings": false } in xaendar.json to allow it.`

- **Cause:** A static `sandbox`/`allow`/`allowfullscreen`/`referrerpolicy`/`csp`/`credentialless` in a branch of an @if or @switch of the tag of an <iframe>: when the src changes with the branch, the new page is already loading without the restriction, though the DOM shows it.
- **Fix:** Write it on the tag, or two frames in an @if block: `@if (file().ours) { <iframe src="{ file().url }"></iframe> } @else { <iframe src="{ file().url }" sandbox=""></iframe> }`.

### `[TypeChecker] attributeName="href" in a conditional binding of a <set> applying directives makes the browser follow a URL one of them may have written in another attribute, which no check reaches: write it outside of the binding, or choose between two <set> with an @if block, or set "security": { "rejectUnsafeBindings": false } in xaendar.json to allow it.`

- **Cause:** A static `attributeName` naming an `href` (or `http-equiv="refresh"`) in a branch of the tag of an element applying directives: their host attributes (`to`, `values`, `content`…) are checked when they start, before the branch makes a URL of them.
- **Fix:** Write it on the tag, or two elements in an @if block.

### `@HostAttribute('sandbox') on <iframe> sets a restriction of the <iframe> from a value of the application, which the browser applies only to the page it loads next: write it as a static attribute, or set "security": { "rejectUnsafeBindings": false } in xaendar.json to allow it.`

- **Cause:** Thrown at run time by a @HostAttribute writing an attribute the template type-check would reject: `@HostAttribute('onclick')`/`('srcdoc')` throw when the class is declared, element-dependent ones (iframe restrictions, SVG animation of href, meta refresh) when the directive or component starts on that element. Uses the `security` of the project (`__XAENDAR_SECURITY__`).
- **Fix:** Write the attribute in the template, or listen with @HostListener.

### `Xaendar: the URL bound to href runs code (javascript:alert(1)): href is left out, as "security": { "urls": "remove" } in xaendar.json asks.`

- **Cause:** With `"security": { "urls": "remove" }` (the default), a javascript:, vbscript: or non-media data: URL (an SVG image counts as code where it is opened or framed, not in the src, srcset, poster or href of an SVG <image> showing it) bound to an attribute holding URLs (href, src, every image of srcset, every URL of ping…), in a template or a @HostAttribute, in the browser or on the server: the attribute is left out, the warning written in development only. For a data: URL it reads `… is a data: URL that is not an image (SVG excluded), an audio or a video in base64 without parameters …`: a recording with its codecs (`data:audio/webm;codecs=opus;base64,…`) in the href of a link is one.
- **Fix:** Bind a URL of the application, or mark one it builds with trustUrl().

### `Xaendar: the URL bound to src loads a resource from an origin the application does not trust (https://videos.example.net/embed/42): src is left out, as "security": { "resourceUrls": "remove" } in xaendar.json asks.`

- **Cause:** With `"security": { "resourceUrls": "remove" }` (the default), an absolute URL bound to an attribute loading a resource (<iframe>/<embed>/<frame> src, <embed> code, <object> data/codebase, <link>/<base> href) whose origin is not in trustedOrigins: the attribute is left out, the warning written in development only.
- **Fix:** Add the origin to "trustedOrigins" (as URL.origin writes it), or mark the URL with trustResourceUrl(). A URL starting with // is read as https: whatever the page: from an http: origin (local development), write the URL with http://.

### `Xaendar: the URL bound to href runs code (javascript:alert(1)): it is written as it is. Bind a URL of the application, or mark it with trustUrl() when the application trusts it, or set "security": { "urls": "remove" } in xaendar.json to leave it out.`

- **Cause:** With `"security": { "urls": "warn" }`, a javascript:, vbscript: or non-media data: URL (an SVG image counts as code where it is opened or framed, not in the src, srcset, poster or href of an SVG <image> showing it) bound to an attribute holding URLs (href, src, every image of srcset, every URL of ping…), in a template or a @HostAttribute, in the browser or on the server. With "remove" the attribute is left out (`… is left out, as "security": { "urls": "remove" } …`, in development only). A build for production warns shortly: `Xaendar: href: URL failing the urls of security (…)`.
- **Fix:** Bind a URL of the application, mark one it builds with trustUrl(), or set "urls": "remove".

### `Xaendar: the URL bound to src loads a resource from an origin the application does not trust (https://videos.example.net/embed/42): it is written as it is. Bind a URL of the application, add its origin to "trustedOrigins", or mark it with trustResourceUrl() when the application trusts it, or set "security": { "resourceUrls": "remove" } in xaendar.json to leave it out.`

- **Cause:** With `"security": { "resourceUrls": "warn" }`, an absolute URL bound to an attribute loading a resource (<iframe>/<embed>/<frame> src, <embed> code, <object> data/codebase, <link>/<base> href) whose origin is not in trustedOrigins.
- **Fix:** Add the origin to "trustedOrigins" (as URL.origin writes it), mark the URL with trustResourceUrl(), or set "resourceUrls": "remove". A URL starting with // is read as https: whatever the page: from an http: origin (local development), write the URL with http://.

### `"trustedOrigins" of the security of xaendar.json lists cdn.example.com, which is not an origin: write its scheme, its host and its port, if any, as https://cdn.example.com`

- **Cause:** A trustedOrigins entry without scheme, or with a path, query or fragment; the build fails.
- **Fix:** Write `https://cdn.example.com`, `http://localhost:8080`.

### `The allowAttributes of the sanitizer list onclick, keeping an attribute the browser runs (on*, srcdoc): render a trusted HTML with trustHtml(), or with a sanitizer of the application, instead`

- **Cause:** Options of @@innerHtml/sanitizeHtml keeping what always runs code: on*/srcdoc in allowAttributes (also `The allowElements of the sanitizer list script…` for script, base, meta, and `The urlSchemes of the sanitizer list javascript…`).
- **Fix:** Render trusted HTML with trustHtml(), or pass a sanitizer such as DOMPurify.

### `Xaendar: @@innerHtml on the <p> of <app-comment> wrote its HTML without the tags <p>, <ul>, <li>, which that element cannot hold: apply it to a <div> for blocks, a <ul> for an <li> without its list, a <tbody> for a <tr> without its table`

- **Cause:** A warning in development, once for each tag and element: the HTML of @@innerHtml holds tags the browser would close the element for, or the one holding it: the sanitizer removes them and keeps their content.
- **Fix:** Apply the directive to an element that can hold the HTML: a `div` or an `article` for blocks, a `ul` for an `li` without its list, a `tbody` for a `tr` without its table.

### `@@innerHtml is applied to an <article> the template gives content: the HTML replaces it, write the element empty, e.g. <article @@innerHtml(html="{ html }") />`

- **Cause:** In development, an element applying @@innerHtml that the template gives content: the directive writes its HTML before the children render, and the next HTML replaces them.
- **Fix:** Write the element empty, and put a fallback in the HTML itself.

### `'valuechange' is not an event of <ex-quantity-picker>: the listener hears it only when it is dispatched on the element, or bubbles up to it from its content (composed, to leave a shadow root). Set "strictEvents": false in xaendar.json to turn this warning off.`

- **Cause:** A warning, not an error: a listener for an event that is neither an output of the component nor an event of its element: a different case, a misspelled name, or an event bubbling up from the content of the element.
- **Fix:** Match the name of the accessor, letter by letter. For an event that bubbles up on purpose, keep the binding (narrow `$event` with `$event as CustomEvent<T>`), or set `"strictEvents": false` in xaendar.json.

### `'count' is a signal or a function, not the value to write: call it to read its value, count().`

- **Cause:** A signal, or a method, without its parentheses in a text, an attribute or a string of the template: it would write the code of the function.
- **Fix:** Call it: { count() }.

### `'open' is a signal or a function, always true: call it to read its value, open().`

- **Cause:** A signal, or a method, without its parentheses in the condition of a class or of a part, or after a !: a function is always true.
- **Fix:** Call it: class.on="{ open() }", { !open() }.

### `'count' is a signal or a function, not the value expected here: call it to read its value, count().`

- **Cause:** A signal, or a method, without its parentheses where its value is expected: an input of a component or of a directive, a style property, the list of a @for, an argument of a call.
- **Fix:** Call it: quantity="{ count() }".

### `'items' is a signal, whose length is the one of a function: call it to read its value, items().length.`

- **Cause:** The length, or the name, of a signal without its parentheses: a signal is a function, so they are the ones of the function, not of its value.
- **Fix:** Call it: @if (items().length), { user().name }.

### `'user()' is a value, not the signal or the function expected here: give it without calling it, user.`

- **Cause:** The value of a signal, or of a resource, where the signal itself is read: the resources an @await lists, the rows of @@virtualRows, an input taking a signal.
- **Fix:** Give it without the parentheses: @await (user), @@virtualRows(rows="{ rows }").

### `An object is written as [object Object]: toggle each class with class.name="{ … }", or give it to @@class.`

- **Cause:** An object literal in a text or in an attribute, or an object or a list, by its type, given to class, style or part, which take a string. The rest of the message follows the attribute; for a list it starts with “A list is written with commas between its items”.
- **Fix:** Toggle the classes, the style properties and the parts one by one (class.active="{ on() }"), or give the object to the @@class and @@style directives.

### `This listener does nothing: open() only reads the signal. Write it, as in open.set(…), or call a method of the component.`

- **Cause:** A warning: the handler of an event calls a signal without arguments, which gives its value and changes nothing.
- **Fix:** Write the signal, as in (click)="open.set(true)", or call a method of the component.

### `` { id() } is written as text: an attribute holds either a text or one expression. Write href="{ `/users/${id()}` }", or, to keep the braces, href="{ '/users/{ id() }' }". ``

- **Cause:** A warning: a { } beside a text in the value of an attribute, which the browser gets as it is written.
- **Fix:** Bind a template literal, as the message shows, or a string holding the braces when they are meant.

### `The rows are tracked by their index: when the items are sorted, or one is added or removed before others, <input> keeps what the user wrote for another item. Track a key of the item, as in track item.id, or write track ($index) when the items never change place.`

- **Cause:** A warning: a @for whose rows hold a field is tracked by $index, so that each field stays at its position while the items move.
- **Fix:** Track a stable key of the item. When the items never move, write the index between parentheses, track ($index), and the warning goes.

### `<usercard> is no element of HTML, SVG or MathML: the browser renders its content alone, with no style nor behavior. Write the selector of a component, which holds a hyphen, or an element that exists. If browsers have it, list it in customElements of xaendar.json.`

- **Cause:** A warning: a tag with no hyphen that is no element, a mistyped name or a component written without its selector. The browser creates an unknown element, which renders only what it holds.
- **Fix:** Write the selector of the component (<user-card>), after importing it, or the right name of the element. One some browser has and the compiler does not know yet goes in `customElements` of xaendar.json, which silences the warning, the one on its events too.

### `"user-name" is not an input of UserCard. Did you mean "userName"? To write the attribute, use attr.user-name.`

- **Cause:** A warning: an attribute on the tag of a component that resembles one of its inputs without being one. It is written on the element, where nothing reads it, and the input keeps its value.
- **Fix:** Write the input with the name of its accessor, or its alias. An attribute meant for a stylesheet is written with attr., and the warning goes.

### `"placehodler" is no attribute of <input>. Did you mean "placeholder"? To keep the name, use attr.placehodler.`

- **Cause:** A warning: a mistyped attribute of an HTML element, which the browser ignores. Only a name resembling an attribute of that element is reported.
- **Fix:** Correct the name. One meant for a stylesheet or a script is written with attr., or as a data-* attribute.

### `"className" is no attribute of HTML: write class.`

- **Cause:** A warning: an attribute named as in JSX, or as a property of the element: className, htmlFor, defaultValue, innerHTML. The ones differing by the case alone, as tabIndex, are read by HTML and not reported.
- **Fix:** Write what the message says: the attribute of HTML, or the directive doing the same.

### `"onClick" is no listener: write (click)="…".`

- **Cause:** A warning: a listener written as in JSX. HTML reads it as its onclick attribute, whose text runs as a script: the methods of the component do not exist there.
- **Fix:** Write the event between parentheses, (click)="save()".

### `"v-if" is a directive of Vue, which does nothing here: write a block, @if (condition) { … }.`

- **Cause:** A warning: a syntax of another framework, as v-if, v-for, ng-if, ngModel, or a binding of Vue, which the message tells by its name (":title" is written as in Vue). The browser gets it as an attribute it does not know.
- **Fix:** Write the syntax of the templates the message gives.

### `'click.stop' is not an event of <button>: a listener has no .stop. Write (click), and call $event.stopPropagation() in the method.`

- **Cause:** A warning: a modifier other frameworks give a listener (.stop, .prevent, .once, .passive, .capture). The name is read whole, as the one of an event nothing dispatches, so the method is never called.
- **Fix:** Listen to the event without the modifier and call the method of $event, or declare the listener in the class with @HostListener and its options.

### `<img> has no alt: a screen reader may read the name of its file. Describe the picture, alt="…", or write alt="" when it is decorative.`

- **Cause:** A warning: a picture without a text in its place. An <area> with a link, an <input type="image"> and an <iframe>, whose text is its title, have a message of their own.
- **Fix:** Write what the picture says to who sees it. alt="" tells that it says nothing, and the screen readers skip it.

### `(click) on <li> is out of reach of the keyboard: put a <button> inside it.`

- **Cause:** A warning: a click on an element the keyboard does not reach. Nothing is reported on an element with an interactive role, a listener of a key, a directive, or holding a control, a component or a <slot>, whose clicks bubble up to it.
- **Fix:** Put a <button> in the element, with the listener or under it. On a <div> or a <span>, role="presentation" says that another control does the same.

### `<a> without href is no link, and the keyboard does not reach it: write where it leads, href="…", or a <button> for an action.`

- **Cause:** A warning: an <a> used for its click alone, without href or with one leading nowhere (href="#", javascript:). One with aria-current or aria-disabled, the place of a link that is not one now, is not reported.
- **Fix:** Write the address, with (click) beside it if needed, or a <button>. href="#top" leads to the top of the page on purpose.

### `<button> has no text a screen reader can read: write one in it, or aria-label="…".`

- **Cause:** A warning: a button or a link holding only an icon, or a text hidden by aria-hidden="true". An empty heading and a <label> without its field have a message of their own.
- **Fix:** Write a text in it, or an aria-label.

### `tabindex="3" comes before everything else of the page, out of its order: write tabindex="0", or tabindex="{ 3 }" when it is meant.`

- **Cause:** A warning: a positive tabindex, which the Tab key reaches before every element without one, wherever it is in the page.
- **Fix:** Write tabindex="0" and put the element where it is read. A value written as an expression is not checked.

### `"yes" is no value of aria-expanded: write true or false.`

- **Cause:** A warning: a static value, a name ("aria-labeledby" is no attribute of ARIA) or a role ("buton" is no role of ARIA) that ARIA does not have. The screen readers ignore it, as if it were not written.
- **Fix:** Write one of the values listed, or the name suggested.

### `role="checkbox" needs aria-checked, which a screen reader reads with it: write it, or use <input type="checkbox">.`

- **Cause:** A warning: a role without the attribute telling its state, as aria-checked of a checkbox, aria-valuenow of a slider, aria-level of a heading.
- **Fix:** Bind the attribute, aria-checked="{ checked() }", or write the element of HTML, which has the state and the keyboard too.

### `[TypeChecker] [(value)] binds the input "value" and its event "valueChange", which XCounter does not both declare: declare a model with @Model, or an input and an event with these names.`

- **Cause:** A two-way binding on a component or directive with no input of that name, or no event of change: an @Property without @Model, an aliased model bound by the name of its property, or a misspelled name.
- **Fix:** Declare the input with @Model (or add an @Event named after the input followed by Change), or bind the model by its alias.

### `[TypeChecker] [(value)] binds a model of a component or of a directive: <input> is not a component imported in the template.`

- **Cause:** A two-way binding on a native element, or on a custom element of another library: they declare no model.
- **Fix:** On an input, a select or a textarea, bind the model of @@fieldValue of @xaendar/forms: @@fieldValue([(value)]="name") (api/forms.md). On another element, bind the attribute and listen to its event.

### `Property 'set' does not exist on type 'Computed<number>'.`

- **Cause:** A two-way binding naming a signal that cannot be written: a computed, an input (`InputSignal`), a plain field or method.
- **Fix:** Bind a `signal()` or a model of the component; for a derived value bind the input and the event separately.

### `[TypeChecker] Unknown property "shade" on @@exTint (TintDirective has no @Property with this name).`

- **Cause:** An input the directive does not declare.
- **Fix:** Use the name of a @Property of the directive.

### `[TypeChecker] "showValue" is the property of an input of XCard declaring the alias "show-value": bind it as show-value="…", or write the attribute of the element with attr.showValue="…".`

- **Cause:** A template binding an input by the name of its property, while the input declares an alias: the name of the property would be an attribute of the element, which the input never reads.
- **Fix:** Bind the input by its alias, or write attr.showValue when the attribute of the element is meant.

### `[TypeChecker] Attribute "lang" is written more than once on <x-card>: "lang" is not an input of XCard, so lang="…" and attr.lang="…" write the same attribute of the element`

- **Cause:** x and attr.x on the same element (or one in a conditional binding) when x is not an input: both write the attribute. On a custom element of another library it reads "it is not a component imported in the template". Two names differing only by the case of their ASCII letters (lang and LANG, Lang and attr.lang) write one attribute too, since the parser of the browser reads the name of an attribute in any case: the message then names both as written, `Attribute "LANG" is written more than once on <x-card>: the parser of the browser reads the name of an attribute in any case, so lang="…" and LANG="…" write the same attribute of the element`.
- **Fix:** Keep one of them.

### `No route matches "/usres/42". Did you mean "/users/:id"?`

- **Cause:** The `to` of `@@routerLink` or `@@prefetch` matches no route of the table registered (`Register`). The closest path is written only when it is a typing mistake away; a computed part reads `${number}`. `router.navigate('/usres/42')` in code gives the error of TypeScript instead, whose type names `No route matches "/usres/42"`.
- **Fix:** Fix the target, or add the route to the table. Never widen the target to `string` nor cast it.

### `Type 'HTMLDivElement' does not satisfy the expected type 'HTMLInputElement'.`

- **Cause:** On the selector of a directive: it is applied to an element its class is not written for, class MaskDirective extends CustomDirective<HTMLInputElement>. TypeScript then lists the members the element misses.
- **Fix:** Apply it to the element the class names, or widen the argument of CustomDirective when the directive works on the others too: a union (HTMLInputElement | HTMLTextAreaElement), or HTMLElement for any element.

### `Type 'string' does not satisfy the expected type 'number'.`

- **Cause:** A static value, always a string, bound to an input of another type (a static value is checked as its literal, so a union of literals takes the values it lists).
- **Fix:** Bind an expression: count="{ 3 }", or let the attribute write the input (`@Attribute() @Property(0)`), whose static value the component converts.

### `Type 'string' does not satisfy the expected type 'number'.` on the selector of a `@plural` (`'string'` and `'number'` swapped for a `@select`)

- **Cause:** With `@xaendar/i18n` installed. The value a `@plural` selects on is not a `number`, `null` or `undefined`, or the one of a `@select` is not a `string`, `null` or `undefined`. A `@case ('other')` of a `@select` whose value is a union of texts without it is `Type '"other"' is not comparable to type '"female" | "male"'.`, reported on the `@case`.
- **Fix:** Convert the value (`Number(x)`, a text of the model), or remove the `@case` no value reaches.

### `Property 'secret' is private and only accessible within class 'XCard'.`

- **Cause:** A private or protected member read by the template.
- **Fix:** Make the member public.

### `Property 'LIMIT' does not exist on type 'XCard'.`

- **Cause:** A module constant read by the template without importing it: the expressions read the members of the class and the names the template imports.
- **Fix:** Import it in the template: @import { LIMIT } from './limits.ts'.

### `This comparison appears to be unintentional because the types '1' and '2' have no overlap.`

- **Cause:** A readonly member initialized with a literal has a literal type, and the template is checked with it.
- **Fix:** Annotate the member with a wider type.

### `Argument of type 'string' is not assignable to parameter of type 'never'.`

- **Cause:** A @for iterating a string, which would render a row per character, or a value that may be one, as string | string[] (the message then names that type).
- **Fix:** Iterate an array of what you need, e.g. [...word] in a computed signal.

### `[Parser] @empty must follow the block of a @for`

- **Cause:** An @empty that does not follow the closing brace of a @for.
- **Fix:** Write it right after the block of the @for: } @empty { … }.

### `[Parser] @empty takes no parameters: it is rendered while the @for has no items`

- **Cause:** An @empty followed by parentheses.
- **Fix:** Remove them: @empty { … }.

### `Error: @for iterates an array, a number or an iterable (a Map, a Set…), not a string`

- **Cause:** A @for whose expression gives, at runtime, a string, null, undefined or a value that is not iterable, typed as any.
- **Fix:** Give it an array, a number or an iterable, e.g. an empty array instead of null.

### `'task' is a template variable, not a signal: remove the parentheses and read it as task, since the variables of a template (@for, @let, parameters of a template) hold their values`

- **Cause:** A variable of @for, a @let or a parameter of a template called as a function, here in the track expression: they hold values, not signals.
- **Fix:** Remove the parentheses: track task.id. A variable whose value is a function is called as usual.

### `@switch is not exhaustive: no @case covers "delivered". Add the missing @case, or replace @default never; with a @default branch.`

- **Cause:** A @switch ending with @default never; whose cases do not cover every value of the type of its expression: a missing case, or a type no list of cases can cover, such as string.
- **Fix:** Add a @case for each value named, or replace @default never; with a @default block.

### `[Parser] @default never; cannot be declared with a @default branch: it states that the @case branches cover every value of the @switch`

- **Cause:** A @switch declaring both @default never; and a @default block.
- **Fix:** Keep one of the two: @default never; to check the cases, the @default block to render the other values.

### `[Parser] @default never; must be the last item of a @switch`

- **Cause:** A @case written after @default never;.
- **Fix:** Move @default never; to the end of the @switch.

### `[Lexer] @default never declares no branch: end it with a semicolon, as in @default never;`

- **Cause:** @default never written without its semicolon, or followed by a block.
- **Fix:** Write @default never; without block, or a @default block without never.

### `'prices.coffee' is possibly 'undefined'.`

- **Cause:** The strict options of tsconfig.json, such as noUncheckedIndexedAccess, apply to templates too.
- **Fix:** Use ?. or ??, or a precise type.

### `Module '"<path>"' has no exported member 'Callout'.`

- **Cause:** An @import naming something the module does not export.
- **Fix:** Import it by its exact exported name; the default export is imported as default as name.

### `'title' is also a member of XCard: import it under another name (… as name), or rename the member.`

- **Cause:** A name the template imports is also a member of the component, inherited ones included: an expression reading it would be ambiguous.
- **Fix:** Import it under another name: @import { title as heading } from './utils.ts'.

### `[TypeChecker] "root" is reserved in templates: import it under another name (… as name).`

- **Cause:** A symbol imported as root, $event, globalThis, ReturnType, InstanceType or a name starting with __, which the compiler uses for itself.
- **Fix:** Import it under another name with as.

### `[TypeChecker] "field" is read before the element it names is created: only an event handler or the content of a @defer can read an element ref declared after it`

- **Cause:** An interpolation, a binding, a condition, the iterable of a @for or an argument of a @render reading an element ref whose element comes after it in its scope.
- **Fix:** Move the element before the expression, or read the variable from an event handler or in a @defer, which run once the template is rendered.

### `[TypeChecker] The track expression of a @for cannot read the element ref "field": track the item, a property of it, or $index`

- **Cause:** An element ref read by the track expression of a @for.
- **Fix:** Track the item, a property of it, or $index.

### `Argument of type 'string' is not assignable to parameter of type '__Template<unknown[]>'.`

- **Cause:** A @render calling a name that is not a template declared in its scope or in an enclosing one, nor holds one: a member, an import or an element ref, rendered then as the template it should hold.
- **Fix:** Declare the template where the @render can see it, or call an expression whose value is a TemplateRef, e.g. @render row()(item) for a query or an input.

### `[TypeChecker] Template "row" is declared among HTML elements, and its content cannot be rendered among SVG elements: declare it in the namespace it is rendered in`

- **Cause:** A @render inside an <svg> (or a <math>) of a template declared among HTML elements, or the other way round: the content is created in the namespace of the declaration. The build reports it as [Generator] too.
- **Fix:** Declare the template in the namespace of its @render.

### `[TypeChecker] "field" is read by the template rendered by @render row before the element it names is created: render the template after the element, or read the ref from an event handler`

- **Cause:** The content of a template reads an element ref of an enclosing scope, outside of an event handler, and a @render of the template comes before the element of the ref.
- **Fix:** Move the @render after the element, or pass the value as an argument.

### `[TypeChecker] "total" is read before its @let: only an event handler or the content of a @defer can read a @let declared after it`

- **Cause:** An interpolation, a binding, a condition, the iterable of a @for, an argument of a @render or the value of a @let, its own included, reading a @let that comes after it in its scope.
- **Fix:** Move the @let before the expression, or read it from an event handler or in a @defer, which run once the template is rendered.

### `[TypeChecker] "total" is read by the template rendered by @render row before its @let: render the template after the @let, or read it from an event handler`

- **Cause:** The content of a template reads a @let of an enclosing scope, outside of an event handler, and a @render of the template comes before the @let.
- **Fix:** Move the @render after the @let, or pass the value as an argument.

### `[TypeChecker] The track expression of a @for cannot read the @let "total": track the item, a property of it, or $index`

- **Cause:** A @let read by the track expression of a @for.
- **Fix:** Track the item, a property of it, or $index.

### `'total' is a template variable, not a signal: remove the parentheses and read it as total, since the variables of a template (@for, @let, parameters of a template) hold their values`

- **Cause:** A @let called as a function: it holds its value, not a signal.
- **Fix:** Remove the parentheses: { total }. A @let whose value is a function is called as usual.

### `Expected 2 arguments, but got 1.`

- **Cause:** A @render passing fewer or more arguments than the template declares parameters: reported on the @render, or on the extra arguments.
- **Fix:** Pass one argument per parameter.

### `[TypeChecker] Property "name" needs a value: write name="…" or name="{ expression }". An attribute without a value is only valid on a native element, or on an input declaring @Attribute.`

- **Cause:** An input of a component or a directive written like a boolean attribute: <x-card name>.
- **Fix:** Give it a value: name="text" or name="{expression}". The form without a value is only for the attributes of native elements (<input disabled />), and for an input declaring `@Attribute` (`@Attribute() @Property(false)`), whose bare attribute is `''`, `true` for a boolean.

### `@Attribute on name is written by the attribute "name", whose text cannot be converted from a default value that is not a boolean, a number or a string: give @Attribute a function converting it, e.g. @Attribute(value => new Date(value))`

- **Cause:** `@Attribute()` (or a name) on an input whose default is `undefined`, `null`, an object, or a required input: the conversion of the text cannot be deduced. Thrown when the class is defined.
- **Fix:** Give `@Attribute` the conversion: `@Attribute(value => new Date(value)) @Property<InputSignal<Date | null>>(null)`.

### `@Attribute on name is written by the attribute "name" and declares a transform: give @Attribute a function converting the text of the attribute into the value transform takes`

- **Cause:** `@Attribute()` with a `transform`: the conversion deduced from the default would not give what `transform` takes.
- **Fix:** `@Attribute(value => …)` returning the type `transform` takes.

### `@Attribute on name of TintDirective is written by the attribute "name": only a component hears its attributes, while the inputs of a directive are bound by the templates`

- **Cause:** `@Attribute` on an input of a directive (thrown when the directive is created).
- **Fix:** Remove it: the templates bind the inputs of a directive.

### `@Attribute on name decorates no input: write it above the @Property or @Model of the accessor`

- **Cause:** `@Attribute` or `@Reflected` written below the `@Property`/`@Model` of the accessor (applied first, decorators run from the bottom) or on an accessor without one. Reported by the build, thrown when the class is defined.
- **Fix:** Move it above: `@Attribute() @Property(0) accessor size!: InputSignal<number>;`.

### `@Property of MyEl.size declares the reflect option, which is now a decorator: write @Reflected() above it, giving it the name of the attribute`

- **Cause:** The options `reflect` and `attribute` of `@Property`/`@Model`, replaced by the decorators `@Reflected` and `@Attribute`.
- **Fix:** `@Property(false, { reflect: true, attribute: true })` becomes `@Attribute() @Reflected() @Property(false)`; a name or a conversion goes to the decorator: `@Attribute(value => new Date(value))`, `@Reflected('data-level')`.

### `[TypeChecker] @@exList declares type arguments, but ListDirective is not generic.`

- **Cause:** Type arguments (@@exList<Row>(…), <ex-list(Row)>) on a directive or a component whose class has no type parameters.
- **Fix:** Remove them, or add the type parameters to the class.

### `[TypeChecker] @@exList declares 3 type arguments, but ListDirective has 2 type parameters (Item, Key).`

- **Cause:** More type arguments than the class has type parameters.
- **Fix:** Pass at most one argument per type parameter, in their order.

### `[TypeChecker] <div> declares type arguments, but only a WebComponent imported in the template can declare them.`

- **Cause:** Type arguments after the name of a native element or of a custom element of another library: <div(Row)>.
- **Fix:** Remove them: only the tags of imported generic components take type arguments.
