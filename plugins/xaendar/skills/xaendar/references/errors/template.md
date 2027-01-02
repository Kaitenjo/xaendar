# Template errors: lexer, parser and transform

Messages prefixed `[Lexer]`, `[Parser]` and `[Transform]`.

## Lexer

### `[Lexer] Unknown flow-control keyword`

- **Cause:** An @ in text starts a block: a keyword written without a space before its parenthesis (@if(…)), a keyword that does not exist (@unless, @foreach), or a plain @, as in an email address.
- **Fix:** Write a space, a tab or a line break after the keyword, and &commat; or an interpolation such as { '@' } for a literal @.

### `[Lexer] Comment never closed: '<!--' without '-->'`

- **Cause:** An HTML comment opened with <!-- and never closed.
- **Fix:** Close the comment with -->.

### `[Lexer] Unexpected end of the template: a tag, an interpolation or an @import is not closed`

- **Cause:** A template ending inside a tag, a closing tag, an interpolation, the cast closing it or an @import, as in <p>{ name, { name as string, a < b or a < at the end of a text, @import { Card from './card'; without its }, or @import { Card } from './card ending the template before the quote closing its path: what follows the <, the { or the @import would be dropped.
- **Fix:** Close the tag, the interpolation, the list of the @import with its } or its path with its quote, and write &lt; or { '<' } for a literal <.

### `[Lexer] A tag name starts with a letter, not '…': write a '<' in a text as &lt;`

- **Cause:** A < followed by something other than a letter (a digit, a symbol), which HTML reads as text: a comparison written in a text (1 <2), or a tag name starting with a digit.
- **Fix:** Write &lt; (or { '<' }) for a literal <, and start the tag names with a letter.

### `[Lexer] Unexpected character 'p' after '/': expected '>' to close self-closing tag`

- **Cause:** A literal < in text, as in 1 < 2, is read as the start of a tag.
- **Fix:** Write { '<' }.

### `[Lexer] Attribute value must start with double quotes '"'`

- **Cause:** An attribute value in single quotes, or without quotes.
- **Fix:** Use double quotes for every attribute value.

### `[Lexer] An attribute is written with its name, name="{ … }": the ones of an object cannot be written together`

- **Cause:** Braces where the name of an attribute is expected, as in Svelte or JSX: {...attrs}, which would write every member of an object, or {disabled}, short for an attribute of the same name.
- **Fix:** Write each attribute with its name, disabled="{ disabled() }". For one present only at times, use @if in the tag or a value which is null.

### ``[Lexer] The value of an attribute bound with { } is one expression, closed by '"' right after its '}': to join text and values, bind a template literal, e.g. title="{ `Hello ${name}` }"``

- **Cause:** A value starting with an expression followed by text or by a second expression, e.g. title="{ name } b".
- **Fix:** Bind one expression: a template literal joins text and values, e.g. title="{ `${name} b` }". A value not starting with a brace is static, its braces kept as text.

### `[Lexer] A listener makes one call: do the rest in a method`

- **Cause:** A listener doing something after its call: another statement, (click)="save(); close()", or an operator, (click)="save() + close()". A method called on what another returns is one call, (click)="dialog()?.close()".
- **Fix:** Call a single method, and do the rest in it.

### `[Lexer] The value of a listener ends with its call: write '"' right after the ')'`

- **Cause:** A space between the call and the quote closing the value, (click)="save() ", or no closing quote at all.
- **Fix:** Write the double quote right after the last parenthesis: (click)="save()".

### `[Lexer] A listener is a call, not an arrow function: write the call alone, e.g. (click)="save()"`

- **Cause:** An arrow function as listener, (click)="() => save()" or (click)="event => save(event)", as in React.
- **Fix:** Write the call alone: (click)="save()", with $event among its arguments when the method reads the event.

### `[Lexer] A listener cannot call a method with ?.(: write a method that does it`

- **Cause:** The optional call of a method which may be missing, (click)="select?.(1)". A ?. before the name of the method is accepted, (click)="cart?.clear()".
- **Fix:** Write a method of the component calling it, select(value) { this.onSelect?.(value); }, and call that method.

### `[Lexer] A listener cannot start with a parenthesis: write a method that does it`

- **Cause:** A value choosing what the method is called on, (click)="(draft() ?? saved()).open()".
- **Fix:** Write a method of the component doing it, and call that method. A value which may be missing needs no parentheses: (click)="dialog()?.close()".

### `[Lexer] Event handler cannot be empty`

- **Cause:** An empty value, (click)="".
- **Fix:** Name a method: (click)="go()".

### `[Lexer] (click)="save" calls no method: write a call, e.g. (click)="save()"`

- **Cause:** The name of a method as listener, without its parentheses, as Vue and Svelte take one. An event of a template calls a method.
- **Fix:** Add the parentheses, (click)="save()", with $event among the arguments when the method reads the event: (click)="save($event)".

### `[Lexer] No spaces are allowed in event handler name`

- **Cause:** An assignment as listener, such as (click)="open = true", or a space or a new line between the calls of a chain, (click)="dialog() .close()".
- **Fix:** Move the assignment into a method. Write the calls of a chain with nothing between them.

### `[Lexer] Expected { after @import`

- **Cause:** A default import: @import Card from …
- **Fix:** Use a named import: @import { Card } from …, or @import { default as Card } from … for a default export.

### `[Lexer] The path of an @import ends on its line: close its quote before the line break`

- **Cause:** The path of an @import without its closing quote on the same line, as a string of JavaScript cannot hold a line break.
- **Fix:** Close the quote of the path; escape a quote it holds ('./o\'brien').

### `[Lexer] The path of an @import holds an escape a module rejects: write \x with two hexadecimal digits, \u with four or a code point between braces, and no octal escape but \0 before no other digit`

- **Cause:** An escape the string of a JavaScript module cannot hold, in the path of an @import: a hexadecimal or a Unicode escape without all its digits ('./\x4', './\u{}'), a code point past 10FFFF ('./\u{110000}'), or a backslash before a digit but a lone \0 ('./\1', './\01', './\8'): a module rejects the legacy octal escapes, \8 and \9. The path is read as JavaScript reads the string, its other escapes included: './\u0061' imports './a', and a backslash before a line break stands for nothing.
- **Fix:** Write the character itself, or its hexadecimal or Unicode escape: './\x01', './\u00e8', './\u{1F600}'. \0 is the null character when no digit follows it.

### `[Parser] 'class' is not a valid name for an import: it must be an identifier, e.g. { default as Card }`

- **Cause:** An import named by a reserved word of JavaScript, as in @import { A as class } or @import { default }: no expression could read it, and the generated module could not import it.
- **Fix:** Name the import by an identifier: @import { A as Klass }, or @import { default as Card } for a default export.

### `[Parser] 'Card' is already imported: import it once, or give this import another name with as, e.g. { Card as other }`

- **Cause:** Two imports of the template under the same name, in one @import or in two: the generated module would declare the name twice.
- **Fix:** Import the symbol once, or give one of the imports another name with as: @import { Card as LegacyCard } from './legacy'.

### `[Lexer] Directives cannot be declared inside another directive`

- **Cause:** A directive written inside the parentheses of another one.
- **Fix:** Write the directives one after the other on the tag.

### `[Lexer] The properties of a structural directive cannot be bound conditionally`

- **Cause:** An @if or @switch inside the parentheses of a structural directive.
- **Fix:** Apply the whole directive inside the condition, once per branch.

### `[Lexer] Structural directives cannot listen to events: they hold no element to dispatch them on`

- **Cause:** A listener inside the parentheses of a structural directive.
- **Fix:** Write the listener on the tag, outside the directive.

### `[Lexer] An element ref takes no value: write #name, which names the element it is declared on`

- **Cause:** A value given to an element ref, as in #field="name".
- **Fix:** Write #field alone: it names the element it is declared on.

### `[Lexer] An element ref names the element whatever branch is selected: declare #name among the bindings of the tag, outside of its conditional bindings`

- **Cause:** A #name inside the block of a conditional binding, or inside the parentheses of a directive (… outside of its directives).
- **Fix:** Declare the variable directly on the tag.

### `[Lexer] An element ref is just #name, without parentheses`

- **Cause:** Parentheses after the name of an element ref.
- **Fix:** Write #name alone.

### `[Lexer] @render calls a template by its name, followed by its arguments in parentheses, e.g. @render row(item), or an expression whose value is a template, e.g. @render row()(item)`

- **Cause:** A @render without what it calls, without the parentheses of the arguments, or with a space between what it calls and the parentheses.
- **Fix:** Write @render name(arguments), with () when the template has no parameters, or @render expression()(arguments) for a template given by an expression.

### `[Lexer] @let declares a name and its value, ending with a semicolon, e.g. @let address = user().address;`

- **Cause:** A @let without its name or its =, or whose block closes before its ;. The same message is reported as [Parser] when the template ends before the ;, or the value is missing.
- **Fix:** Write @let name = value; with a ; ending the value.

### `[Lexer] A cast needs a type after "as", e.g. { value() as string }`

- **Cause:** An `as` closing an interpolation or an argument of a listener without the type after it: { value() as }.
- **Fix:** Write the type after as, or drop the cast.

### `[Lexer] Type arguments cannot be empty`

- **Cause:** Empty type arguments: @@exList<>(…) on a directive, <ex-picker()> on a component.
- **Fix:** Write the types, or drop the brackets.

### `[Lexer] The type arguments of a directive must be followed by its bindings between parentheses, e.g. @@selector<string>(name="value")`

- **Cause:** Something other than ( after the type arguments of a directive (@@exList<Row>x).
- **Fix:** Open the bindings right after the type arguments: @@exList<Row>(items="{rows()}").

### `[Lexer] ''' cannot be part of an attribute name`

- **Cause:** An attribute name, a directive selector (`… cannot be part of a directive selector`) or a tag name (`… cannot be part of a tag name`), holding a character no HTML name holds: a quote, <, \ or a control character (shown as U+0007): often a missing space or = (title'x'), or a quote typed twice.
- **Fix:** Remove the character from the name, and write the value after = between double quotes.

### `[Lexer] '-' cannot be part of an element ref: write #name with letters, digits, _ and $`

- **Cause:** An element ref whose name is not a name of JavaScript (#my-input): the expressions of the template read it as a variable.
- **Fix:** Name it in camelCase: #myInput.

## Parser

### `[Parser] '\' cannot be part of an event name`

- **Cause:** An event name holding a quote, <, \ or a control character. A key event takes any key ((keydown.\)): only the name of another event is checked.
- **Fix:** Rename the event, or write the key event as keydown.<key>.

### `[Parser] <legacy:div> names a scope, which holds only components: div is not a custom element name`

- **Cause:** A scope written before a native element, or before a name that is not a custom element name.
- **Fix:** Write the native element without a scope.

### `[Parser] <style> cannot be written in a template: the styles of a component go in its stylesheet (styleUrl)`

- **Cause:** A <style>, or a <script> (`… the code of a component goes in its class, the scripts of the page in its HTML`), anywhere in a template, in an <svg> or a standard <template> too.
- **Fix:** Move the styles into the stylesheet of the component (styleUrl), the code into its class.

### `[Parser] <plaintext> cannot be written in a template: the parser of the browser never closes it, reading as its text whatever follows it, the rest of the page included. Show a preformatted text with <pre>`

- **Cause:** A <plaintext> in a template: the parser of the browser never closes it, so whatever follows its start tag in the HTML of the server, the rest of the component and of the page included, would be its text.
- **Fix:** Show a preformatted text with <pre>, whose text { value } escapes.

### `[Parser] <math> cannot be written inside SVG content: the parser of the browser reads it as an SVG element, not as MathML. Write it inside a <foreignObject>`

- **Cause:** A <math> written directly in SVG content: the parser of the browser creates an SVG element named math, so nothing below it is MathML, nor HTML where the template expects it.
- **Fix:** Write the <math> inside a <foreignObject>, whose content is HTML.

### `[Parser] <svg> cannot be written inside MathML content: the parser of the browser reads it as a MathML element, not as SVG. Write it inside an <annotation-xml>`

- **Cause:** An <svg> written in MathML content out of an <annotation-xml>: the parser of the browser creates a MathML element named svg, so nothing below it is SVG, nor HTML where the template expects it.
- **Fix:** Write the <svg> directly inside an <annotation-xml>, or inside an element whose content is HTML, such as <mtext>.

### `[Parser] <xmp> cannot be written inside <select>: the parser of the browser reads its content as markup there, not as text, so a value interpolated in it would be elements of the page. Write it out of the <select>`

- **Cause:** A raw text element (<xmp>, <iframe>, <noembed>, <noframes>) below a <select>, an <mglyph> or an <malignmark>: the server writes its text as it is, and the parser of the browser reads it there as markup, so a value of the application would become elements of the page.
- **Fix:** Move the element out of the <select> (or of the <mglyph>, the <malignmark>); show a text there with an element whose text escapes, such as <option> or <span>.

### `[Parser] <div> cannot be written inside SVG content: it is an HTML element, which the browser does not render there. Write it inside a <foreignObject>`

- **Cause:** An element only HTML has (<div>, <span>, <img>, <button>…) written directly in the content of an <svg> or of a <math>: the browser creates an SVG or MathML element of that name, which shows nothing of what the HTML one does, and reading the HTML of the server closes the <svg> at many of them, moving them out of the drawing.
- **Fix:** Write it inside a <foreignObject> of the <svg>, with its width and its height, or inside an <mtext> of the <math>; show a text of the drawing with <text>.

### `[Parser] <b> cannot be written inside the <title> of an <svg>: the browser shows its text alone. Write text, interpolations and blocks only`

- **Cause:** An element, a component or a @render inside the <title> of an <svg>, or of one of its elements: the browser shows a <title> as a tooltip and reads it to assistive technologies, always as its text alone, and it may read the <title> in the HTML of the server as the one of HTML, whose content is text.
- **Fix:** Compute the text with an interpolation, in a block if needed, e.g. <title>@if (unit()) { { value() } { unit() } }</title>, or move the element out.

### `[Parser] <x-chart> cannot be written inside SVG content: the parser of the browser creates no custom element there, and reads what the server writes for it as markup. Write it inside an element whose content is HTML, as a <foreignObject>`

- **Cause:** A component, or any custom element, written in SVG or MathML content, or below an <mglyph> or an <malignmark>: the browser creates an element of SVG or MathML there, never the custom element, and reads the shadow root the server writes for it as elements of that namespace, the text of a raw text element of its template included.
- **Fix:** Write the component inside an element whose content is HTML: a <foreignObject> of the <svg>, an <mtext> or an <annotation-xml encoding="text/html"> of the <math>.

### `[Parser] @render cannot be written inside <mglyph>: the parser of the browser reads what it writes there as MathML, not as HTML. Write it out of the <mglyph>`

- **Cause:** A @render below an <mglyph> or an <malignmark>: the template it writes is HTML for the compiler, MathML for the parser of the browser, which reads a component or a raw text element of that template as markup.
- **Fix:** Write the @render out of the <mglyph> (or of the <malignmark>).

### `[Parser] <xmp> cannot hold an interpolation inside a <template>: a @render may write it where the parser of the browser reads its content as markup, as below a <select>, so its value would be elements of the page. Write the element where it is shown`

- **Cause:** A raw text element (<xmp>, <iframe>, <noembed>, <noframes>) holding an interpolation inside a <template> declared by name: the compiler does not know where a @render writes it, and below a <select> the browser reads its text as markup, so a value of the application would become elements of the page.
- **Fix:** Write the element where it is shown, out of the <template>, or show the value with an element whose text escapes, such as <pre>.

### `[Parser] The template nests more than 512 elements, blocks and bindings into one another: move part of it into a component or a template`

- **Cause:** A template nesting more than 512 levels of elements, blocks and conditional bindings, as the HTML parser stops nesting elements at 512, or an @if followed by more than 512 @else if, each branch being nested in the one before it.
- **Fix:** Move part of the content into a child component or a <template> rendered with @render; write a long chain of @else if as a @switch.

### `[Parser] The expression nests more than 256 operations, calls, accesses or groups into one another: split it with @let, or move it into a member of the component`

- **Cause:** An expression, or the type of a cast, of a parameter of a template or a type argument of an element or a directive, so deeply nested (thousands of chained operators, calls, casts or parentheses, often generated) that compiling it would exhaust the stack.
- **Fix:** Split it into several @let, compute it in a member of the component, or name a part of the type with a type alias.

### `[Parser] 'field' is declared twice in the same scope, as an element ref and as a @let: give one of them another name.`

- **Cause:** Two element refs, @let or a ref and a @let with the same name in one scope, or one named like a variable of the block opening it: the item, an alias or an implicit variable of a @for, a parameter of the template, the error of a @catch or of an @error.
- **Fix:** Rename one of them: a nested scope (a block, the row of a @for, the content of a template) can reuse the name. Only templates may share a name.

### `[Parser] Expected closing tag div while file is over`

- **Cause:** An element the template never closes.
- **Fix:** Write the closing tag (</div>), or self-close an element without content (<div />).

### `[Parser] <br> is a void element, which holds no content: close it with />, as <br />`

- **Cause:** A void element of HTML (<br>, <input>, <img>…) written without />, with content or with an end tag: it holds no content, so the browser would never show it, and the HTML the server writes would put it beside the element.
- **Fix:** Self-close the element (<br />) and move its content after it.

### `[Parser] Expected closing tag div, found DIV`

- **Cause:** A closing tag written with a different case.
- **Fix:** Write opening and closing tags the same way.

### `[Parser] </span> closes no element: no <span> is open where it is written`

- **Cause:** An end tag with no element of that name open where it is written: a stray one, one written twice, or one closing a void element.
- **Fix:** Remove it, or open the element before it: elements close in the order they are opened.

### ``[Parser] '}' closes the block holding <p>, which is still open: write </p> before it, or the brace as text, &rbrace; or { '}' }``

- **Cause:** A } in the content of an element written in a block: there it closes the block, while the element opened in the block is still open. Outside of blocks a } in a text is text.
- **Fix:** Close the element before the }, or write the brace as text: &rbrace; or { '}' }.

### `[Parser] @else must follow the block of an @if or of an @else if`

- **Cause:** An @else or @else if not following the block of an @if: text or an element between them, a second @else, or one among the attributes of an element following no conditional binding.
- **Fix:** Put it right after the closing brace of the @if or of the @else if.

### `[Parser] @case must be written inside the braces of a @switch`

- **Cause:** A @case or @default outside of a @switch, after its closing brace, or among the attributes of an element outside of a conditional @switch.
- **Fix:** Move it inside the braces of the @switch it belongs to.

### `[Parser] Attribute "title" is bound more than once on <p>`

- **Cause:** The same attribute written twice on an element, or both outside and inside a conditional binding. On a native element two names differing only by the case of their ASCII letters (id and ID) are the same attribute: the parser of the browser reads them in lower case and keeps the first (data-É and data-é stay two).
- **Fix:** Bind it only inside the condition, in every branch that needs it.

### `[Parser] Class "on" is bound more than once on <p>`

- **Cause:** The same class.name written twice on an element, or both outside and inside a conditional binding.
- **Fix:** Toggle it once, combining the conditions in its expression, or in every branch of one condition.

### `[Parser] class.on toggles the class by the value of an expression: class.on="{expression}"`

- **Cause:** A class binding with a static value, or without a value.
- **Fix:** Bind it to an expression in braces: class.on="{ active() }".

### `[Parser] "[class.on]" is not a binding: brackets declare only a two-way binding, [(name)]="signal": write class.on="{ expression }"`

- **Cause:** A name in brackets other than a two-way binding, as Angular writes the bindings of properties, classes and styles: [title], [class.on], [style.width.px], [attr.title].
- **Fix:** Remove the brackets: class.on="{ active() }", style.width.px="{ width() }", title="{ hint() }".

### `[Parser] class. names no class: write class. followed by the name of the class, e.g. class.active="{ expression }"`

- **Cause:** A class binding without the name of the class after class., or with a bracket the name does not close, or closes without opening it (class.w-[12px).
- **Fix:** Write the name of the class after the dot, class.active="{ … }", or bind the whole string with class="{ … }".

### `[Parser] attr.class cannot be written: class is merged with the directives and the component writing it, bound with class="…" and class.name="{ expression }"`

- **Cause:** attr.class or attr.style: class and style are merged key by key, never written whole.
- **Fix:** Write class="…" / style="…", class.name or style.name.

### `[Parser] attr. names no attribute: write attr. followed by the name of the attribute, e.g. attr.title="…"`

- **Cause:** attr. with nothing after the dot.
- **Fix:** Name the attribute: attr.title="…".

### `[Parser] attr.title cannot be bound inside a directive: bind it on the element`

- **Cause:** attr.x in the parentheses of a directive or of a structural directive, or in one of their conditional bindings: a directive binds only its properties.
- **Fix:** Write attr.title on the element.

### `[Parser] [(attr.title)] binds a model of a component or of a directive, while attr. writes an attribute of the element, which has no event of change: write attr.title="{ expression }"`

- **Cause:** A two-way binding of attr.x.
- **Fix:** Bind the attribute one way, attr.title="{ … }", or bind a model [(value)].

### `[Parser] "[(value)x]" is not a two-way binding: write [(name)]="signal"`

- **Cause:** An attribute name starting with [( that is not [(name)]: something after the )], spaces or brackets in the name, or an empty name.
- **Fix:** Write the name of the model between [( and )].

### `[Parser] [(value)] binds a writable signal, named without braces nor call: [(value)]="signal"`

- **Cause:** A two-way binding without a value, with an empty one, or with an interpolation ([(value)]="{ count() }").
- **Fix:** Name the signal as it is: [(value)]="count".

### `[Parser] [(value)] binds a writable signal, named without braces nor call: a member, a variable of the template or one of their properties, e.g. [(value)]="count"`

- **Cause:** A two-way binding whose value is a call (count()), uses ?., or is any other expression than a name or a chain of property accesses.
- **Fix:** Name the signal without calling it; for a computed value, bind the input and the event separately: value="{ total() }" (valueChange)="setTotal($event.detail)".

### `[Parser] style.color sets the style property by the value of an expression: style.color="{expression}"`

- **Cause:** A style binding with a static value, or without a value.
- **Fix:** Put the value in braces, style.color="{ 'red' }", or write it in the style attribute.

### `[Parser] style.width.PX does not name a style property: write it in kebab-case or in camelCase, followed by its unit if any, e.g. style.width.px, or a custom property, e.g. style.--accent`

- **Cause:** A style binding whose property holds characters a property cannot, or whose unit is not lowercase letters or %, or is followed by more than one unit.
- **Fix:** Write the property in kebab-case or camelCase, and at most one unit in lowercase.

### `[Parser] style.width.foo sets width in "foo", which is not a unit of CSS: write one of them, e.g. px, rem, %, vh`

- **Cause:** A style binding whose unit is not one of CSS.
- **Fix:** Write a unit of CSS in lowercase, or bind the property without unit and write the unit in the value.

### `[Parser] Style property "width" is bound more than once on <div>`

- **Cause:** The same style property set twice on an element, also with different units, or on the element and in one of its conditional bindings.
- **Fix:** Bind it once, or in different branches of the same condition.

### `[Parser] style.color cannot be bound inside a directive: bind it on the element`

- **Cause:** A style binding in the parentheses of a directive, which only bind its properties.
- **Fix:** Write it on the element, or set it from the directive with @HostAttribute('style.color').

### `[Parser] Part "on" is bound more than once on <p>`

- **Cause:** The same part.name written twice on an element, or both outside and inside a conditional binding.
- **Fix:** Toggle it once, or in different branches of the same condition.

### `[Parser] part.on exposes the part by the value of an expression: part.on="{expression}"`

- **Cause:** A part binding with a static value, or without value.
- **Fix:** Bind an expression in braces, `part.on="{ selected() }"`; a part always exposed goes in the static `part="on"`.

### `[Parser] part.a:b names no part: write part. followed by one name, without whitespace, comma nor colon, e.g. part.selected="{ expression }"`

- **Cause:** Nothing after `part.`, or a name holding a comma or a colon, which exportparts could not forward.
- **Fix:** Write one name after the dot.

### `[Parser] part.on cannot be bound inside a directive: bind it on the element`

- **Cause:** A part binding in the parentheses of a directive, or in a conditional binding inside them.
- **Fix:** Write it on the element, or expose it from the directive with @HostAttribute('part.on').

### `'nope' is not a part of <x-tabs>, which exposes tab, selected: exportparts forwards only the parts the component exposes.`

- **Cause:** A warning of the editor and of the build (from the browser environment): a name before the `:` of a static `exportparts` entry (also written `attr.exportparts`) that the template of the component (or the manifest of its library) does not expose. Not reported when the component computes `part`/`exportparts` with an expression or renders a template it is given.
- **Fix:** Use a part the component exposes (the hover of its tag lists them), or expose it in the component.

### `@HostAttribute('part.') names no part` / `@HostAttribute('part.a:b') names a part holding whitespace, a comma or a colon, which exportparts could not forward: write one name, e.g. 'part.selected'`

- **Cause:** Thrown in development, when the class is declared: nothing, or more than one name, after `part.`.
- **Fix:** `@HostAttribute('part.selected')`, or the whole string with `@HostAttribute('part')`.

### `[Parser] class.on cannot be bound inside a directive: bind it on the element`

- **Cause:** A class binding in the parentheses of a directive, or in a conditional binding inside them, which only bind the properties of the directive.
- **Fix:** Move it among the bindings of the element.

### `[Parser] "ctrl" is not a modifier of the key event "keydown.ctrl.s": alt, control, meta, shift or code`

- **Cause:** A key event (`keydown.*`, `keyup.*`) with a part before the key that is not a modifier: the modifiers are `alt`, `control`, `meta`, `shift`, plus `code` to match `event.code`.
- **Fix:** Write the modifier by its name, `(keydown.control.s)`, or put the key last.

### `[Parser] The key event "keydown." names no key: write it after the last dot, e.g. keydown.enter`

- **Cause:** A key event ending with a dot.
- **Fix:** Write the key after the last dot: `(keydown.enter)`, `(keydown.space)` for the space bar, `(keydown.dot)` for the period.

### `[Parser] The key event "keydown.shift.shift.a" names "shift" twice`

- **Cause:** A key event naming a modifier, or `code`, more than once.
- **Fix:** Name each modifier once: `(keydown.shift.a)`.

### `[Parser] Directive "exTint" is applied more than once on <p>`

- **Cause:** The same directive applied twice to one element.
- **Fix:** Apply it once; switch its inputs with a condition if needed.

### `[Parser] 'user(); as u' must be a single expression, got '; as u' after 'user()'.`

- **Cause:** More than one expression where one is expected, as in @if (x; as y) or a; b.
- **Fix:** Write a single expression; read the value again inside the block.

### `[Parser] Expected an expression.`

- **Cause:** An expression holding nothing but spaces or comments, as in @if () or title="{}", which would be written as nothing.
- **Fix:** Write the expression; remove the binding or the block if it has none.

### `[Parser] 'row(, item)' misses an expression.`

- **Cause:** An argument missing from a call, as in @render row(, item) or (click)="select(, item)": the parser would drop it, passing the next argument in its place.
- **Fix:** Write every argument, or remove the extra comma.

### `[Parser] 'a ? b' is not a valid expression: ':' expected.`

- **Cause:** An expression TypeScript reads only by recovering from an error, as in { a ? b }, { a. }, foo(a b), items[] or 08: the browser could not run the code written from it. The message ends with the error of TypeScript.
- **Fix:** Complete the expression: the branch of a ternary, the name after a dot, the comma between arguments.

### `[Parser] An interpolation has one brace on each side: write { count() }, not {{ count() }}.`

- **Cause:** An interpolation written with two braces on each side, as in Angular and in Vue: the inner ones make an object.
- **Fix:** Write one brace on each side: { count() }.

### `[Parser] '++' and '--' are not allowed inside template expressions: they assign.`

- **Cause:** An increment or a decrement in an expression, as in { count++ } or (click)="pick(index++)": it assigns, which an expression may not, and a template variable cannot be assigned at all.
- **Fix:** Write the new value in a method of the class: (click)="next()" with next() { this.count.update(count => count + 1); }.

### `[Parser] 'this' is not written in templates, which read the members of the component by their name, e.g. { label } or (click)="save()".`

- **Cause:** An expression or a handler reading a member through this or super, as in { this.label() } or (click)="this.save()": a template reads the members of the component by their name, and a handler headed by this was read as a member named this.
- **Fix:** Drop this: { label() }, (click)="save()". To call the method of the parent class, override it in the class and call super there.

### `[Parser] A tagged template literal is written on one line in templates: the code generated from the template, indented line by line, cannot keep the line breaks its tag reads as written. Write them as \n, or as ${'\n'} where the tag reads the raw strings (String.raw).`

- **Cause:** A tagged template literal going on to a new line, as in { String.raw`a<new line>b` } or { dedent`<new line>text` }: the generated code is indented line by line, which would add spaces to its strings, and its tag reads them as written, so it cannot be written on one line with the same value either. An untagged literal on several lines is fine: it is written on one line with the same value; so is a substitution going on several lines (${<new line>x<new line>}), which is code, not a string the tag reads.
- **Fix:** Write the line breaks as \n in the literal, or as ${'\n'} where the tag reads the raw strings, as String.raw does: { String.raw`a${'\n'}b` }. A longer text goes in a member of the class.

### `[Parser] '??' cannot share an operand with '||' or '&&' without parentheses, e.g. (a ?? b) || c.`

- **Cause:** ?? sharing an operand with || or && without parentheses, as in { a ?? b || c }, which JavaScript rejects.
- **Fix:** Add the parentheses that tell the order: { a ?? (b || c) } or { (a ?? b) || c }.

### `[Parser] 'number + 1' is not a type alone: a cast closes a whole interpolation or argument, so nothing follows its type. Cast inside a call (format(value as Date)) or compute the value in the class.`

- **Cause:** Something after the type of a cast, as in { count as number + 1 }: the code would drop it, rendering count.
- **Fix:** Cast an argument of a call ({ format(value as Date) }), or compute the value in the class.

### `[Parser] 'number); alert(1); (0' is not a valid type: ',' expected.`

- **Cause:** Text after as that is not a type, as in { a as number); … }: it would leave the parentheses of the type-check code.
- **Fix:** Write a TypeScript type after as.

### `[Parser] A block, a @render or an element with a structural directive cannot be written inside <textarea>, whose content the HTML parser reads as text: the comments marking it on the server would be text too. Compute the text with an interpolation instead, e.g. { done() ? 'Done' : 'Pending' }`

- **Cause:** A block, a @render or an element with a structural directive inside <textarea>, <title> or a raw text element (<xmp>, <noscript>…), whose content the HTML parser reads as text: the comments marking it in the HTML of the server would be shown, and submitted with a form.
- **Fix:** Compute the text with an interpolation, or move the block around the element.

### `[Parser] <b> cannot be written inside <textarea>, whose content the HTML parser reads as text: its tags would be text in the HTML of the server. Write text and interpolations only`

- **Cause:** An element inside <textarea>, <title>, a raw text element (<xmp>, <iframe>…) or a <noscript>, whose content the HTML parser reads as text (a <noscript> in the browser running the scripts, the one hydrating the page): the browser rendering the template creates the element, while the HTML of the server holds its tags as text, which hydration cannot adopt.
- **Fix:** Write text and interpolations only, computing the text with an expression, e.g. <textarea>{ bold ? '*' + text + '*' : text }</textarea>, or move the element out.

### `[Parser] "Style" is read by the parser of the browser in lower case, and a template names style so: write style`

- **Cause:** An attribute of an element naming class, style, part or the prefix attr. with upper-case letters (Style="…", CLASS="…", Class.active, ATTR.title). The parser of the browser reads the name of an attribute in any case, so the HTML of the server would hold a style attribute the template did not merge, or two class attributes of which the browser keeps the first, while a template reads these names in lower case only.
- **Fix:** Write the name as the message says: class, style, part and attr. in lower case. The inputs of a directive keep their case, in its conditional bindings too, and so do the static attributes of a <template> declaring a template (`<template column() Header="…">`), keys of `ContentTemplate.attributes` that no browser parses.

### `[Parser] "viewbox" is read by the parser of the browser as viewBox on an SVG element: write viewBox`

- **Cause:** An attribute of an SVG or MathML element, static or bound, written otherwise than the parser of the browser names it (viewbox, preserveaspectratio, gradienttransform; Fill, which it reads as fill). The browser gives its own name to the attribute the server writes, while the code rendering the template would write the name as it is, which SVG does not read: the picture would show on the page of the server alone.
- **Fix:** Write the attribute as the message says: in lower case, but for the SVG attributes holding upper-case letters (viewBox, preserveAspectRatio, gradientTransform, stdDeviation…) and definitionURL of MathML. Inside a <foreignObject> the attributes of the HTML elements are named in any case.

### `[Parser] "strokeWidth" is no attribute of SVG: write stroke-width`

- **Cause:** An attribute of an SVG element named as in JSX or as a property: strokeWidth, fillOpacity, textAnchor, clipPath, className, xlinkHref, ariaLabel. The parser of the browser reads it in lower case, strokewidth, which SVG does not know: it would do nothing.
- **Fix:** Write the attribute as the message says: stroke-width, fill-opacity, text-anchor, clip-path, class, href, aria-label.

### `[Parser] <DIV> is read by the parser of the browser as <div>: write <div>`

- **Cause:** A tag written otherwise than the parser of the browser names the element: an HTML or MathML element not in lower case (<DIV>, <SVG>, <My-Card>), an SVG element not named as the parser names it (<clippath> for <clipPath>, <foreignobject>). The browser gives its own name to the element the server writes, while the code rendering the template would create the element as written, which no style, query or hydration finds, or an HTML element drawing nothing for an <SVG>.
- **Fix:** Write the tag as the message says: in lower case, but for the SVG elements holding upper-case letters (clipPath, foreignObject, linearGradient, feGaussianBlur…).

### `[Parser] <UserCard> is no element of HTML: a component is written with the tag its selector gives it, e.g. <user-card>`

- **Cause:** A tag written as the class of a component, as in Vue, React or Svelte. When the class is imported by the template the message starts with <UserCard> names what the template imports as UserCard. In a template the tag of a component is the selector of its @WebComponent, a custom element name with a hyphen.
- **Fix:** Import the class with @import, if it is not yet, and write its selector as the tag: <user-card />. The tag in the message is only an example made from the name: the one to write is the selector of the component.

### `[Parser] The encoding of an <annotation-xml> decides whether the browser reads its content as HTML or as MathML: write it as a static attribute, e.g. encoding="text/html"`

- **Cause:** An <annotation-xml> whose encoding is bound or written by a branch of a conditional binding: the parser of the browser reads its content as HTML for text/html or application/xhtml+xml, as MathML otherwise, while the code rendering the template creates its content in a namespace chosen when it is compiled.
- **Fix:** Write the encoding as a static attribute, e.g. <annotation-xml encoding="text/html">, and render two elements with @if if it varies.

### `[Parser] @for has at most three sections, separated by ";": write its aliases in the third one, separated by ",", e.g. 'i = $index, c = $count'.`

- **Cause:** A @for with a fourth section, as in track item; i = $index; c = $count: it would be ignored, its aliases with it.
- **Fix:** Write the aliases in the third section, separated by commas: track item; i = $index, c = $count.

### `[Parser] 'FirstAssignment' is not allowed inside template expressions.`

- **Cause:** A construct forbidden in expressions. The same message names the others: 'new', function expressions, 'RegularExpressionLiteral', 'CommaToken'.
- **Fix:** Move the logic into a method or a computed signal of the class.

### `[Parser] A cast with 'as' only closes a whole interpolation or an argument of a call, e.g. { value() as string }, { format(value() as Date) } or (click)="select($event as MouseEvent)".`

- **Cause:** A cast of something that is not an argument of a call: { (item as Row).id }, { a + (b as number) }, [value as Row].
- **Fix:** Cast the whole interpolation or an argument ({ item as Row }, { show(item as Row) }), or type the value in the class.

### `[Parser] 'let i' is not a valid alias identifier.`

- **Cause:** An alias of @for written with let.
- **Fix:** Write the alias as index = $index.

### `[Parser] 'package' is reserved in templates: give the item another name.`

- **Cause:** An item or an alias of @for named as a word reserved in strict mode (let, static, package, interface, private, protected, public, implements, yield, await), as eval or arguments, which the generated module, strict, cannot declare, or as a name the generated code uses (root, $event, a name starting with __ or $$).
- **Fix:** Give the item or the alias another name.

### `[Parser] <input> declares more than one element ref (#first, #second): an element has a single name`

- **Cause:** Two element refs on the same element.
- **Fix:** Keep one name per element.

### `[Parser] <div> cannot declare #panel: its structural directives may not render it. Declare the ref on an element inside it, whose content is a scope of its own`

- **Cause:** An element ref on an element a structural directive is applied to, directly or by a conditional binding.
- **Fix:** Declare it on an element inside, or render the element with an @if and declare the variable inside the block.

### `[Parser] '2fields' is not a valid name for an element ref: it must be an identifier.`

- **Cause:** An element ref named by something other than an identifier; 'root' is reserved in templates is reported for root, $event, the names starting with __ or $$, and the words a strict module cannot declare (let, static, package, eval, arguments…).
- **Fix:** Use an identifier the generated code does not reserve.

### `[Parser] '2total' is not a valid name for a @let: it must be an identifier.`

- **Cause:** A @let named by something other than an identifier; 'root' is reserved in templates is reported for root, $event, the names starting with __ or $$, and the words a strict module cannot declare (let, static, package, eval, arguments…).
- **Fix:** Use an identifier the generated code does not reserve.

### `[Parser] The content of a <template> is static HTML, which the code using the template clones: it cannot interpolate values, render blocks or declare templates. Declare a template with <template name(…)> and render it with @render to bind values`

- **Cause:** An interpolation, a block or the declaration of a template in the content of a standard <template> element, one declaring no name with its parameters (`<template row>` without parentheses is one too, with the attribute row): its content is cloned by code, and nothing in it could react.
- **Fix:** Declare a template with a name and its parameters, <template row(item: Item)>, and render it with @render, or keep the content static.

### `[Parser] <b> is in the content of a <template>, static HTML which the code using the template clones: it takes only static attributes`

- **Cause:** An element in the content of a standard <template> element binds an attribute to an expression, toggles a class, listens to an event, declares an element ref or applies a directive.
- **Fix:** Write only static attributes in the content, or declare a template with a name and its parameters and render it with @render.

### `[Parser] A <template> cannot declare a shadow root with "shadowrootmode": the server writes the shadow root of each component`

- **Cause:** A standard <template> element with shadowrootmode, shadowrootclonable, shadowrootdelegatesfocus or shadowrootserializable, in any case, also written with `attr.`.
- **Fix:** Remove the attribute: a component has its own shadow root, written by the server when it renders it.

### `[Parser] <TEMPLATE> is written in lower case, <template>: the parser of the browser reads it as a <template> whatever its case`

- **Cause:** A <template> of HTML written with an upper case letter: the parser of the browser reads it as a <template>, whose children are its content, while the browser would create an element holding them.
- **Fix:** Write it in lower case, `<template>`.

### `[Parser] <h1> is marked with i18n but holds no text: a message is a text, which interpolations and elements may be written in, e.g. <h1 i18n>Hello, { name() }!</h1>`

- **Cause:** With `@xaendar/i18n` installed (its compiler extension reads `i18n`; without the package it is an ordinary attribute). An element with the `i18n` attribute whose content holds no text with a character other than whitespace: it is empty, or holds only interpolations and elements without text.
- **Fix:** Write the text of the message, with the interpolations and the elements inside it, or remove `i18n`. To translate an attribute write `i18n.title` instead.

### `[Parser] A message holds only text, interpolations and elements: a block, a @let, a @render or a <template> cannot be written inside <p>, marked with i18n. Mark the content of each branch apart, e.g. @if (done()) { <span i18n>Done</span> }`

- **Cause:** With `@xaendar/i18n` installed (its compiler extension reads `i18n`; without the package it is an ordinary attribute). An element with `i18n` holding, at any depth, a block (`@if`, `@for`, `@switch`, `@defer`…), a `@let`, a `@render` or a `<template>`: the translation of the message could not move it.
- **Fix:** Mark the content of each branch with `i18n` apart, or write the text in the message and the block around the element.

### `[Parser] <b> cannot be marked with i18n inside the message of <p>: the message holds it, which a translation moves as it is. Mark the elements apart, or the one holding them only (an attribute of one can be marked, with i18n.title)`

- **Cause:** With `@xaendar/i18n` installed (its compiler extension reads `i18n`; without the package it is an ordinary attribute). An element nested in a message carrying `i18n` (its attributes may be marked with `i18n.<attribute>`, each a message of its own). A nested element with a structural directive is rejected too (`<b> cannot apply a structural directive inside the message of <p>`).
- **Fix:** Mark the outer element only, or mark each element apart; for an attribute write `i18n.title`.

### `[Parser] i18n.title marks the attribute title, which <button> does not write: add title="…", the text of the message, e.g. <button i18n.title title="Close">`

- **Cause:** With `@xaendar/i18n` installed (its compiler extension reads `i18n`; without the package it is an ordinary attribute). `i18n.<attribute>` on an element that writes no attribute with that name, writes it without a value (`… whose value is missing`), bound to an expression that is not a template literal with words and values (`… whose value is an expression`: a concatenation, a method, a template literal of values alone), or as a URL with values (`… whose value is a URL bound to an expression`), whose translation the build could not check. A branch of a conditional binding does not count.
- **Fix:** Write the attribute with its text, `title="Close"`, or ``title="{ `Remove ${ name() }` }"`` with a value; choose a URL in the component.

### `[Parser] i18n.onclick marks the attribute onclick of <button>, which is not a text for a page to show: its translation would be code or a restriction the browser applies, which a catalog must not write. Write it in the template alone`

- **Cause:** With @xaendar/i18n installed. The marked attribute is one the browser runs or applies: an event handler (onclick), srcdoc, the sandbox or allow of an <iframe>, the content of a <meta http-equiv="refresh">. On a custom element any name may be marked, as the one of an input.
- **Fix:** Remove the marker. To translate a text the handler shows, use msg in a listener of the component.

### `[Parser] "a b" is not a valid id of a message: write the id after @@ with letters, digits and _ . : - only, e.g. i18n="Greeting of the home page@@home.greeting"`

- **Cause:** With `@xaendar/i18n` installed (its compiler extension reads `i18n`; without the package it is an ordinary attribute). The text after the last `@@` of the value of `i18n` holds a character other than letters, digits, `_`, `.`, `:` and `-`.
- **Fix:** Use an id made of those characters, or leave it out: the id is then a hash of the text.

### `[Parser] Attribute "i18n" is written more than once on <h1>`

- **Cause:** With `@xaendar/i18n` installed (its compiler extension reads `i18n`; without the package it is an ordinary attribute). `i18n` (or the same `i18n.<attribute>`, in any case) written twice on an element.
- **Fix:** Write each marker once, with the whole value `meaning|description@@id`.

### `[Parser] i18n on <h1> must be static, e.g. i18n="description@@id": the message is the text of the template, a bound value is not known when it is compiled`

- **Cause:** With `@xaendar/i18n` installed (its compiler extension reads `i18n`; without the package it is an ordinary attribute). The value of `i18n` or `i18n.<attribute>` is bound to an expression (`i18n="{ x }"`).
- **Fix:** Write the value as a static text.

### `[Parser] i18n of <h1> cannot be written by a branch: a message is written as a static attribute of the element, e.g. <h1 i18n="description">`

- **Cause:** With `@xaendar/i18n` installed (its compiler extension reads `i18n`; without the package it is an ordinary attribute). `i18n` or `i18n.<attribute>` inside a conditional binding of the tag (`<h1 @if (a()) { i18n }>`, nested ones too).
- **Fix:** Write it among the attributes of the tag, outside the conditional bindings.

### `[Parser] A <template> cannot be marked with i18n: a message is the content of an element, or one of its attributes. Mark the elements inside the template, e.g. <h1 i18n>…</h1>`

- **Cause:** With `@xaendar/i18n` installed (its compiler extension reads `i18n`; without the package it is an ordinary attribute). `i18n` or `i18n.<attribute>` on a `<template>`, a standard one or one declaring a template.
- **Fix:** Mark the elements in its content.

### `[Parser] "I18N" is read by the parser of the browser in lower case, and a template names i18n so: write i18n`

- **Cause:** With `@xaendar/i18n` installed (its compiler extension reads `i18n`; without the package it is an ordinary attribute). `i18n` or `i18n.<attribute>` written with upper-case letters, as `class`, `style`, `part` and `attr.` are.
- **Fix:** Write it in lower case.

### `[Parser] A @plural needs its @other: write @other { … } between its braces`

- **Cause:** With `@xaendar/i18n` installed (its compiler extension reads `@plural` and `@select`; without the package they are an unknown keyword). A `@plural` or a `@select` with no `@other`, the form of any value the other branches do not cover. A `@one` and the other branches follow the same rule: each is written once (`A @plural declares its @one once: write it once, or merge the two`).
- **Fix:** Write `@other { … }` among the branches.

### `[Parser] A @case of a @plural takes a number written as it is, an integer or a decimal: write @case (0) { … }. To select on a text, write a @select`

- **Cause:** With `@xaendar/i18n` installed (its compiler extension reads `@plural` and `@select`; without the package they are an unknown keyword). The `@case` of a `@plural` holds a text, a name, a sign or any expression: the message writes it as `=0`. A `@case` of a `@select` holding a number is the same mistake the other way (`A @case of a @select takes a key written as a text between quotes: write @case ('female') { … }. To select on a number, write a @plural`), and one with two values is an error (`A @case of a @plural takes one value: write @case (0) { … }, one @case for each value`).
- **Fix:** Write one number, or one quoted key, per `@case`; a `@plural` selects on a number, a `@select` on a text.

### `[Parser] "a b" is not a valid key of a @select: the message of the catalogs writes it as it is, so write letters, digits, _ and - only, e.g. @case ('female') { … }`

- **Cause:** With `@xaendar/i18n` installed (its compiler extension reads `@plural` and `@select`; without the package they are an unknown keyword). The key of a `@case` of a `@select` holds a character other than letters, digits, `_` and `-`.
- **Fix:** Write a key of these characters, and map the value to it in the component.

### `[Parser] @case (1.0) is written twice in this @plural: write it once, as the first one is the one that is rendered`

- **Cause:** With `@xaendar/i18n` installed (its compiler extension reads `@plural` and `@select`; without the package they are an unknown keyword). Two `@case` of a `@plural` with the same number (`1` and `1.0` are one), or of a `@select` with the same key.
- **Fix:** Keep one of them.

### `[Parser] The second parameter of a @plural is the i18n value of its message, a text between quotes: write @plural (count, 'cart items|shown in the header@@cart.header') { … }`

- **Cause:** With `@xaendar/i18n` installed (its compiler extension reads `@plural` and `@select`; without the package they are an unknown keyword). A second parameter that is not a string literal (a name, a template literal, a concatenation), as the value of `i18n` is static. A third parameter is an error too (`@plural takes the value it selects on and, optionally, the i18n value of its message`). An invalid id is the error of `i18n` (`"a b" is not a valid id of a message`).
- **Fix:** Write the value between quotes, `meaning|description@@id`, each part optional.

### `[Parser] A @select has no @one: its branches are @case, @other, e.g. @select (value) { @case … }`

- **Cause:** With `@xaendar/i18n` installed (its compiler extension reads `@plural` and `@select`; without the package they are an unknown keyword). A branch the block does not declare: a plural category (`@zero`, `@one`, `@two`, `@few`, `@many`) in a `@select`. Between the braces of a `@plural` or a `@select` only its branches are written, each with its own braces (`A @plural holds only its branches (…) between its braces, each one with its own braces: a text, an element or another block cannot be written there`); a branch outside its block is `@one must be written between the braces of a @plural, which declares it`, and a `@case` stacked on another one (`@case (1) @case (2) { }`, valid in a `@switch`) `@case needs its own braces`.
- **Fix:** Use the branches of the block, each one with its braces: one `@case` per value.

### `[Parser] A message holds only text, interpolations and elements: a @plural cannot be written inside a branch of a @plural. A @plural is a message of its own, its branches holding the whole text: write it around the elements, e.g. @plural (count()) { @one { One <b>item</b> } @other { { count() } <b>items</b> } }`

- **Cause:** With `@xaendar/i18n` installed (its compiler extension reads `@plural` and `@select`; without the package they are an unknown keyword). A `@plural` or a `@select` inside the content of an element marked with `i18n`, or inside a branch of another one; or a block, a `@let`, a `@render` or a `<template>` inside a branch (`… cannot be written inside a branch of a @plural. Write it around the @plural instead`), or an element marked with `i18n` or applying a structural directive (`<b> cannot be marked with i18n inside the message of a @plural`).
- **Fix:** Write the whole text in each branch, the elements inside it, and the condition around the block.

### `[Generator] <my-list> cannot receive the template "row" as content: a structural directive is applied to it, whose content is a scope of its own. Apply the directive to an element wrapping it`

- **Cause:** A template declared among the children of a component a structural directive is applied to.
- **Fix:** Apply the structural directive to an element wrapping the component, or pass the template as the value of an input.

### `[TypeChecker] <user-list> reads no content template named "rwo": UserListComponent reads row (@Query.contentTemplate)`

- **Cause:** A <template> among the children of a component under a name none of its content template queries reads. The message lists the names it reads. A component that may read names the compiler cannot know (a query naming its template with a constant, a mixin the compiler cannot read among its base classes, a base class of a library whose manifest describes no template) accepts any name.
- **Fix:** Rename the template to a name the component reads, or add the query to the component.

### `[TypeChecker] <user-list> is given the template "row" more than once, while UserListComponent reads one: pass one, or read them all with @Query.contentTemplateAll`

- **Cause:** Two templates of one name among the children of a component reading one with @Query.contentTemplate or contentTemplateRequired.
- **Fix:** Keep one template, or read them all with @Query.contentTemplateAll.

### `[TypeChecker] <ex-option-list> is missing the content template "option" OptionListComponent requires (@Query.contentTemplateRequired): write <template option(…)> among its children`

- **Cause:** A component reads a template with @Query.contentTemplateRequired and its element is given none of that name.
- **Fix:** Write the template among the children of the element, or read it with @Query.contentTemplate if it may be missing.

### `[TypeChecker] The attributes of the template "row" are read only by @Query.contentTemplateAll, while UserListComponent reads the template with @Query.contentTemplate: remove them, or read the templates with @Query.contentTemplateAll`

- **Cause:** Static attributes on a template the component reads with @Query.contentTemplate or contentTemplateRequired, which give the template alone.
- **Fix:** Remove the attributes, or read the templates with @Query.contentTemplateAll.

### `[TypeChecker] The attributes of the template "column" describe it to a component it is given to as content, which reads them with @Query.contentTemplateAll: write the template among the children of the element of a component, or remove them`

- **Cause:** Static attributes on a template that is not among the children of a component's element.
- **Fix:** Move the template among the children of the component it describes, or remove the attributes.

### `[TypeChecker] Template "column" is declared more than once in this scope, as the templates given as content to components may be: only the component reads them, with @Query.contentTemplateAll. Give the template a name of its own to read it here`

- **Cause:** A @render or an expression reads a name several templates of its scope share (the columns of a table, or the row of two lists).
- **Fix:** Read them in the component with @Query.contentTemplateAll, or give the template rendered here a name of its own.

### `[Parser] A <template> declares only its name, its parameters and static attributes, e.g. <template column(order: Order) header="Total">: it renders nothing where it is declared, but where a @render calls it`

- **Cause:** A bound attribute, an event, a conditional binding, a directive, a ref or type arguments on a <template> declaring a template.
- **Fix:** Move them to the elements inside the template; only static attributes, read by @Query.contentTemplateAll, stay on it.

### `[Parser] The parameters of a template are declared like the ones of a function, each one with its type, e.g. <template row(item: Item, index: number)>`

- **Cause:** The parameters of a template with a missing or doubled comma, a semicolon, or anything but parameters.
- **Fix:** Separate the parameters with single commas: name: Type, name: Type.

### `[TypeChecker] The parameter 'item' of template "row" needs a type or a default value, e.g. item: string or item = '': only a template given to a component reading it from its content (@Query.contentTemplate) takes the types of its arguments from it`

- **Cause:** A parameter with neither a type nor a default value, in a template no component types: only a template given as content to a component whose query declares the parameters takes their types from it. The parser reports the other wrong parameters with the same start: cannot destructure its value, cannot be a rest parameter, cannot be both optional and with a default value, cannot have modifiers or decorators, needs a type (optional) or needs a type after its colon.
- **Fix:** Give the parameter a type, or a default value that gives it its type, or give the template to the component reading it: name: Type, name = value, name: Type = value or name?: Type.

### `[Parser] The parameter 'index: number' of template "row" must be optional or have a default value, as 'dense = false' before it: a @render leaves out only the last arguments`

- **Cause:** A required parameter after an optional one or one with a default value: a @render can only leave out the last arguments.
- **Fix:** Move the required parameters first, or give this one a default value too.

### `[Parser] Template "row" declares the parameter "item" more than once`

- **Cause:** Two parameters with the same name.
- **Fix:** Rename one of them.

### `[Parser] '2row' cannot name a template: it must be an identifier`

- **Cause:** A @render whose name is not an identifier.
- **Fix:** Render the template by its name.

### `[Parser] @render passes each argument to its parameter: spread the values in separate arguments, e.g. @render row(pair()[0], pair()[1])`

- **Cause:** A spread argument (...values) in a @render.
- **Fix:** Pass one argument per parameter.

### `[Parser] @hydrate needs a trigger: use load, idle, timer, visible, interaction, hover, never, or when followed by an expression, each one after prefetch to load the modules only`

- **Cause:** The parentheses of a @hydrate are empty, or hold an empty trigger between two commas.
- **Fix:** List at least one trigger, separated by commas: @hydrate (visible, when ready()); or leave out the parentheses to hydrate when the browser is idle: @hydrate { … }.

### `[Parser] Unknown @hydrate trigger "viewport": use load, idle, timer, visible, interaction, hover, never, or when followed by an expression, each one after prefetch to load the modules only`

- **Cause:** A trigger of a @hydrate is not one of the keywords, or an expression is written without when.
- **Fix:** Use load, idle, timer, visible, interaction, hover or never, and write when before an expression: @hydrate (when open()).

### `[Parser] The trigger "never" stands alone: any other trigger would hydrate the content`

- **Cause:** A @hydrate lists never next to another trigger.
- **Fix:** Remove never to hydrate the content, or the other triggers to leave it as the HTML of the server.

### `[Parser] The trigger "never" loads nothing: it cannot follow prefetch`

- **Cause:** prefetch never is written in a @hydrate: never loads no module.
- **Fix:** Remove it, or write after prefetch the trigger that should load the modules: @hydrate (interaction, prefetch idle).

### `[Parser] A trigger of @hydrate watches the elements of its content: it takes no element ref`

- **Cause:** A trigger of a @hydrate is written with an element ref: visible, interaction and hover of a @hydrate watch the elements of its content, which the server rendered.
- **Fix:** Remove the element ref: @hydrate (hover) { … }; use a @defer to watch another element.

### `[TypeChecker] The trigger "visible" watches the elements the server renders, and this @hydrate renders none: add an element, or a @placeholder holding one to its @client`

- **Cause:** A @hydrate with visible or interaction whose content cannot render an element: a @client without a @placeholder holding one, or only text. Those triggers watch the elements of the server, so they would never fire.
- **Fix:** Add a @placeholder holding an element to the @client, ideally with the size of the content when the trigger is visible; or use idle, load or when.

### `[Parser] The trigger "idle" is declared twice`

- **Cause:** A @hydrate lists the same trigger twice, or two when triggers.
- **Fix:** Keep one of them; join two conditions in the expression of a single when: when a() || b().

### `[Parser] @placeholder must follow the block of a @client or a @defer`

- **Cause:** A @placeholder is not right after the } of a @client or of a @defer (or of a block following the @defer): it stands alone, it follows another block or a text, or it is the second one of a @client.
- **Fix:** Write it right after the block of a @client or of a @defer, once: @client { … } @placeholder { … }.

### `[Parser] The @placeholder of a @client takes no parameters: the server renders it, and the browser replaces it at once`

- **Cause:** A @placeholder following a @client is written with parameters, which only the one of a @defer takes.
- **Fix:** Remove the parentheses: @client { … } @placeholder { … }.

### `[Parser] @defer needs a trigger: use load, idle, timer, visible, interaction, hover, or when followed by an expression, each one after prefetch to load the modules only`

- **Cause:** The parentheses of a @defer are empty, or hold an empty trigger between two commas.
- **Fix:** List at least one trigger: @defer (interaction) { … }; or leave out the parentheses to render the content when the browser is idle: @defer { … }.

### `[Parser] Unknown @defer trigger "never": use load, idle, timer, visible, interaction, hover, or when followed by an expression, each one after prefetch to load the modules only`

- **Cause:** A trigger of a @defer is not one of the keywords (never is a trigger of @hydrate only), or an expression is written without when.
- **Fix:** Use load, idle, timer, visible, interaction or hover, and write when before an expression: @defer (when open()).

### `[Parser] @defer needs a trigger after prefetch: use load, idle, timer, visible, interaction, hover, or when followed by an expression, each one after prefetch to load the modules only`

- **Cause:** prefetch is written without the trigger loading the modules after it.
- **Fix:** Write the trigger after prefetch: @defer (interaction, prefetch idle).

### `[Parser] The trigger "timer" needs a duration, such as timer(500ms)`

- **Cause:** timer is written without the time to wait between its parentheses.
- **Fix:** Write the time, in ms or s: timer(500ms), timer(2s).

### `[Parser] Expected a duration, such as 500ms or 1s, got "soon"`

- **Cause:** The time of timer, of idle, or of a parameter of a @placeholder or a @loading is not a number followed by ms or s.
- **Fix:** Write a number, with decimals or without, followed by ms or s, or alone for milliseconds: timer(1.5s), idle(500).

### `[Parser] The trigger "load" takes no arguments`

- **Cause:** A trigger taking no arguments, load or never, is written with parentheses.
- **Fix:** Remove the parentheses: @defer (load).

### `[Parser] The trigger "hover" takes at most one argument`

- **Cause:** A trigger is written with more arguments than it takes: interaction, hover, idle and timer take one, visible two, the element ref and its options.
- **Fix:** Keep one argument, the element ref of the element to watch: hover(more).

### `[Parser] Expected the element ref naming the element to watch, got "a.b"`

- **Cause:** The argument of visible, interaction or hover is not a name: they watch the element an element ref names.
- **Fix:** Give the element an element ref, and write its name: <button #more>…</button> @defer (hover(more)) { … }.

### `[Parser] Expected the options of the observer as an object literal, such as { rootMargin: '200px' }, got "margin"`

- **Cause:** The options of visible, after the element ref or alone, are not written as an object literal.
- **Fix:** Write the options between braces, reading the members of the component inside them if needed: visible(frame, { rootMargin: margin() }).

### `[Parser] Unknown parameter "after 1s" of @placeholder: use minimum followed by a duration, such as minimum 500ms`

- **Cause:** A parameter of a @placeholder or of a @loading is not one it takes: a @placeholder takes minimum, a @loading after and minimum.
- **Fix:** Use the parameters of the block, each one followed by a time: @placeholder (minimum 500ms), @loading (after 100ms, minimum 1s).

### `[Parser] The parameter "minimum" of @loading is declared twice`

- **Cause:** A parameter of a @placeholder or of a @loading is written twice.
- **Fix:** Keep one of them.

### `[Parser] @loading is declared twice for this @defer`

- **Cause:** A @placeholder, a @loading or an @error written twice after the same @defer.
- **Fix:** Keep one of them: each block follows a @defer once, in any order.

### `[Parser] @loading must follow the block of a @defer or of an @await`

- **Cause:** A @loading or an @error (`@error must follow the block of a @defer or of an @await`) not right after a @defer, an @await or one of the blocks following them.
- **Fix:** Write it right after the block: @defer (idle) { … } @loading { … } @error (error) { … }, or @await (user) { … } @loading { … } @error (error) { … }.

### `[Parser] @loading is declared twice for this @await`

- **Cause:** An @await followed by two @loading blocks (or two @error: `@error is declared twice for this @await`).
- **Fix:** Keep one of each: @await (user) { … } @loading { … } @error (error) { … }.

### `[Parser] The @loading of an @await takes no parameters: it is rendered while one of its resources loads`

- **Cause:** A @loading after an @await with parameters, as the minimum or after of the @loading of a @defer.
- **Fix:** Remove the parentheses: @await (user) { … } @loading { … }.

### `[TypeChecker] The trigger "visible" watches the elements of the @placeholder, and this @defer renders none before its trigger: add a @placeholder holding an element, or name the element to watch with an element ref, such as hover(button)`

- **Cause:** A @defer with visible, interaction or hover without a @placeholder, or with one rendering no element (only text): those triggers watch the elements of the @placeholder, so they would never fire.
- **Fix:** Add a @placeholder holding an element, ideally with the size of the content when the trigger is visible; name the element to watch, as in hover(button); or use idle, load, timer or when.

### `'error' is reserved in templates: give the error of @error another name.`

- **Cause:** The name of the error of an @error, between its parentheses, is not an identifier, or is reserved (`$event`, names starting with `__` or `$$`).
- **Fix:** Give it another identifier: @error (failure) { … }.

### `[Parser] @try needs a @catch: write @catch (error) { … } right after its block`

- **Cause:** A @try block not followed by its @catch, as JavaScript requires.
- **Fix:** Write @catch (error) { … } right after the } of the @try, or remove the @try.

### `[Parser] @catch must follow the block of a @try`

- **Cause:** A @catch not right after the } of a @try: alone, after another block or a text, or the second one of a @try.
- **Fix:** Write it right after the block of a @try, once: @try { … } @catch (error) { … }.

### `[Parser] (click) never runs: the server renders a @placeholder, and the browser replaces it without running its code`

- **Cause:** An element of a @placeholder declares a listener. The server binds no listener, and the browser removes the placeholder without running its code.
- **Fix:** Move the listener to the content of the @client, which the browser renders.

### `'document' exists only in the browser: on the server it is undefined. Read it in a @client block, or check it with typeof.`

- **Cause:** A warning of a project rendering on the server: an expression the server renders reads a global only the browser has.
- **Fix:** Move the expression to a @client block, or check the name with typeof in the same expression: typeof document !== 'undefined' && document.title.

### `[TypeChecker] <tr> cannot be written right inside <table>: the browser moves it. Write it inside a <tbody>`

- **Cause:** In a project with ssr. What the server renders is HTML, where a table holds only its parts, each one in its place: the browser adds a <tbody> around the <tr>, and moves out of the table a text, an element or a component written between its parts. The component would hydrate against other nodes.
- **Fix:** Write the parts the message names: a <tbody> around the rows, a <td> around what a row shows.

### `[TypeChecker] <div> cannot be written inside <p>: the browser closes the <p> before it. Write a <div> in place of the <p>`

- **Cause:** In a project with ssr. The start tag of some elements closes one they are written in: a block (<div>, <ul>, <table>, a heading…) closes a <p>, an <a> an <a>, a <button> a <button>, an <li> an <li>. The blocks and the components between the two change nothing.
- **Fix:** Write the element the message names, or the two one after the other. What only the browser renders (the content of a @client, the template of a component with render: false) is not checked.

### `[TypeChecker] @client is only for a project rendering on the server: declare "ssr" in its xaendar.json, or remove the block`

- **Cause:** A @client or a @hydrate in a project without ssr in xaendar.json: they only mean something for a page rendered on the server.
- **Fix:** Remove the block, keeping its content, or declare ssr in xaendar.json.

### `The ssr option of XCard is only for a project rendering on the server: declare "ssr" in its xaendar.json, or remove the option - <path>`

- **Cause:** The ssr option of @WebComponent in a project without ssr in xaendar.json: it only means something for a page rendered on the server.
- **Fix:** Remove the option, or declare ssr in xaendar.json.

### `[Parser] A type argument cannot be empty`

- **Cause:** An empty type argument between two commas: <Row,, number>.
- **Fix:** Remove the extra comma, or write the type.

## Transform

`[Transform]` messages come from the transform of a compiler extension (`transform(ast, context)`, run by the build before the code is written: `@xaendar/i18n` translating the messages of a template, when the `i18n` option of the plugin is given). Each ends with the part of the template it is about (`----> <text>`), and a warning of an extension (a message with no translation, by default) is shown by Vite with the template and the position instead of failing the build.

### `[Transform] No translation of the message "greeting" in the catalog of "it": Add "greeting": "Hello, {INTERPOLATION}!" to it, translated`

- **Cause:** With `@xaendar/i18n` installed and the `i18n` option of the plugin (`{ locale: 'it', catalog, missing: 'error' }`). A message marked with `i18n`, `i18n.<attribute>`, `@plural` or `@select` has no entry (or an empty one) in `catalog`, and `missing` is `'error'`. With `'warning'` (the default) the build goes on, the text of the template stays, and the same message is a warning (`No translation of the message "greeting" in the catalog of "it": its text stays the one of the template. Add …`); with `'ignore'` nothing is said.
- **Fix:** Add the id with its translation to the catalog (the text to translate is in the message, in the format of the catalogs), or set `missing` to `'warning'` or `'ignore'`.

### `[Transform] The translation of the message "greeting" in the catalog of "it" is not valid: - <problem> (column 5) …`

- **Cause:** With `@xaendar/i18n` installed and the `i18n` option of the plugin. The translation of a message is checked against the message of the template (`checkTranslation` of `@xaendar/i18n/compiler`), and the error lists every problem, then the message and its translation. It is always an error, whatever `missing` says. The translation must: be written in the format of the catalogs (escapes `\\ \{ \} \<`, `{name}`, `<N>…</N>`, `<N/>`; `#` is plain text, the count is `{count}`: a branch writing `#` in its place is a problem; an apostrophe is plain text, and one doubled as in ICU, `C''è`, is a problem); write exactly the placeholders of the message (`{name}` of an interpolation: none added, none left out, one may be written twice) and each element `<N>` once, in the form of the message (`<N/>` only for an element with no content), in any order; be a text when the message is a text, and when it is a `@plural` or `@select` exactly one `{selector, plural, …}` / `{selector, select, …}` with the same selector and `other {…}`; use for a `@plural` the labels `=N` of the message (it may drop some, not add one) and the categories `zero`, `one`, `two`, `few`, `many`, `other` (a language may use more than the template, `few` and `many` for Russian), for a `@select` the keys of the message (dropped or not, never added) and `other`. An element of a `@plural` or `@select` is written at least once in the whole message and at most once in each branch. An attribute (`i18n.title`) has the placeholders of its template literal, none when it is static.
- **Fix:** Correct what each problem says, and keep the placeholders and the elements of the message: a translation moves them, it never adds or drops one.

### `[Transform] The translation of the message "help" in the catalog of "it" gives the attribute href of <a> a URL running code, or loading a resource from an origin the message does not: javascript:…`

- **Cause:** With @xaendar/i18n installed. The translation of a marked URL runs code (javascript:), or it gives an attribute loading a resource into the page (the src of an <iframe>, the href of a <link>) a page of another origin than the message. The catalogs come back from the translators, so the build does not trust their URLs.
- **Fix:** Correct the URL in the catalog: a path of the site, or a page of the origin the template writes.

### `[Transform] The translation of the message "greeting" is a text in the catalog of "it": write it as one, "greeting": "Hello"`

- **Cause:** With `@xaendar/i18n` installed and the `i18n` option of the plugin. The catalog holds a value that is not a string for the id (a number, an object).
- **Fix:** Write the translation as a text.

### `[Transform] @xaendar/i18n reads no option "lang": its options are locale, catalog, missing, as in { locale: 'it', catalog: { greeting: 'Ciao, {INTERPOLATION}!' }, missing: 'warning' }`

- **Cause:** With `@xaendar/i18n` installed and the `i18n` option of the plugin. The options are not an object (`The options of @xaendar/i18n are an object: write …`), name an option it does not read, give a `locale` that is no BCP 47 tag (`The locale of @xaendar/i18n is a BCP 47 tag, a text such as 'it' or 'pt-BR'`), a `catalog` that is no object of texts by id (`The catalog of @xaendar/i18n is an object holding the translation of each message by its id`) or a `missing` other than `'error'`, `'warning'` and `'ignore'`. For a build holding every language the options are `mode`, `sourceLocale`, `catalogs`, `missing`: a `mode` other than `'runtime'` (`The mode of @xaendar/i18n is 'runtime', for a build holding every locale`) and `catalogs` that are no translations by locale (`The catalogs of @xaendar/i18n are an object holding, by locale, …`) are refused alike.
- **Fix:** Write the options as the message shows.

### `[Transform] msg marks a message of the code, and the ones a template writes are neither extracted nor translated. Write it in a getter or a method of the component and read that in the template, or mark the text with i18n`

- **Cause:** With `@xaendar/i18n` installed and the `i18n` option of the plugin. An expression of the template reads `msg`, which the template imports from `@xaendar/i18n` (under any name, or as `ns.msg`): `title="{ msg`Remove ${name}` }"`. The formatters of the package are for the templates, `msg` is for the code. `xd extract-i18n` and the editor report it too.
- **Fix:** Write it in the class, `get removeLabel() { return msg`Remove ${this.name}`; }`, and read it in the template, `title="{ removeLabel }"`. An attribute is marked with `i18n.title`, its value a static text or a template literal, the content of an element with `i18n`.

### `[Transform] msgPlural marks a plural of the code, and the ones a template writes are neither extracted nor translated. Write a @plural block, or write it in a getter or a method of the component and read that in the template`

- **Cause:** With `@xaendar/i18n` installed and the `i18n` option of the plugin. An expression of the template reads `msgPlural`, which the template imports from `@xaendar/i18n` (under any name, or as `ns.msgPlural`). `xd extract-i18n` and the editor report it too.
- **Fix:** Write `@plural (count()) { @one { … } @other { … } }`, or call `msgPlural` in a getter or a method and read it in the template.

### `[Transform] The element ref #terms is declared by an element of a message, which a build holding every locale renders again when the language needs it: only the element and what it holds can read terms. Write the element out of the message to read it elsewhere`

- **Cause:** With "mode": "runtime". A ref (#terms) on an element inside an i18n element is read outside of that element: the build in one language writes the element once, the runtime mode may create it again when the language changes.
- **Fix:** Take the element out of the message, or read the ref only in the element and in what it holds.
