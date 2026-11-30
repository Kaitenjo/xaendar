# Error messages

Messages printed by the Xaendar compiler, build, runtime and CLI, with cause and fix. Search this file for the text of the message (positions and paths are omitted).

## Lexer

### `[Lexer] Unknown flow-control keyword`

- **Cause:** An @ in text starts a block: a keyword written without a space before its parenthesis (@if(…)), a keyword that does not exist (@unless, @foreach), or a plain @, as in an email address.
- **Fix:** Write a space, a tab or a line break after the keyword, and &commat; or an interpolation such as { '@' } for a literal @.

### `[Lexer] Comment never closed: '<!--' without '-->'`

- **Cause:** An HTML comment opened with <!-- and never closed.
- **Fix:** Close the comment with -->.

### `[Lexer] Unexpected end of the template: a tag or an interpolation is not closed`

- **Cause:** A template ending inside a tag, a closing tag or an interpolation, as in <p>{ name or a < b at the end of a text: what follows the < or the { would be dropped.
- **Fix:** Close the tag or the interpolation, and write &lt; or { '<' } for a literal <.

### `[Lexer] A tag name starts with a letter, not '…': write a '<' in a text as &lt;`

- **Cause:** A < followed by something other than a letter (a digit, a symbol), which HTML reads as text: a comparison written in a text (1 <2), or a tag name starting with a digit.
- **Fix:** Write &lt; (or { '<' }) for a literal <, and start the tag names with a letter.

### `[Lexer] Unexpected character 'p' after '/': expected '>' to close self-closing tag`

- **Cause:** A literal < in text, as in 1 < 2, is read as the start of a tag.
- **Fix:** Write { '<' }.

### `[Lexer] Attribute value must start with double quotes '"'`

- **Cause:** An attribute value in single quotes, or without quotes.
- **Fix:** Use double quotes for every attribute value.

### `[Lexer] Event must be included in Double Quotes`

- **Cause:** A listener with more than one statement, such as (click)="save(); close()".
- **Fix:** Call a single method, and do the rest in the method.

### `[Lexer] Event handler cannot be empty`

- **Cause:** An arrow function as listener, such as (click)="() => go()".
- **Fix:** Name a method: (click)="go()".

### `[Lexer] No spaces are allowed in event handler name`

- **Cause:** An assignment as listener, such as (click)="open = true".
- **Fix:** Move the assignment into a method.

### `[Lexer] Expected { after @import`

- **Cause:** A default import: @import Card from …
- **Fix:** Use a named import: @import { Card } from …, or @import { default as Card } from … for a default export.

### `[Lexer] The path of an @import ends on its line: close its quote before the line break`

- **Cause:** The path of an @import without its closing quote on the same line, as a string of JavaScript cannot hold a line break.
- **Fix:** Close the quote of the path; escape a quote it holds ('./o\'brien').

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

### `[Parser] The template nests more than 512 elements, blocks and bindings into one another: move part of it into a component or a template`

- **Cause:** A template nesting more than 512 levels, as the HTML parser stops nesting elements at 512.
- **Fix:** Move part of the content into a child component or a <template> rendered with @render.

### `[Parser] Expected closing tag input while file is over`

- **Cause:** An element never closed: a void element without />, or a string or template literal never closed in an interpolation.
- **Fix:** Self-close void elements (<input />), and close every string and template literal.

### `[Parser] Expected closing tag div, found DIV`

- **Cause:** A closing tag written with a different case.
- **Fix:** Write opening and closing tags the same way.

### `[Parser] No transition function for token of type ELSE`

- **Cause:** An @else not following an @if block.
- **Fix:** Put the @else right after the closing brace of the @if.

### `[Parser] Attribute "title" is bound more than once on <p>`

- **Cause:** The same attribute written both outside and inside a conditional binding.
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

- **Cause:** A class binding without the name of the class after class., or with whitespace or brackets in it.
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

- **Cause:** A warning of the editor and of the build (from the browser environment): a name before the `:` of a static `exportparts` entry that the template of the component (or the manifest of its library) does not expose. Not reported when the component computes `part`/`exportparts` with an expression or renders a template it is given.
- **Fix:** Use a part the component exposes (the hover of its tag lists them), or expose it in the component.

### `@HostAttribute('part.') names no part` / `@HostAttribute('part.a:b') names a part holding whitespace, a comma or a colon, which exportparts could not forward: write one name, e.g. 'part.selected'`

- **Cause:** Thrown when the class is declared: nothing, or more than one name, after `part.`.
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

### `[Parser] A block, a @render or an element with a structural directive cannot be written inside <textarea>, whose content the HTML parser reads as text: the comments marking it on the server would be text too. Compute the text with an interpolation instead, e.g. { done() ? 'Done' : 'Pending' }`

- **Cause:** A block, a @render or an element with a structural directive inside <textarea>, <title> or a raw text element (<xmp>, <noscript>…), whose content the HTML parser reads as text: the comments marking it in the HTML of the server would be shown, and submitted with a form.
- **Fix:** Compute the text with an interpolation, or move the block around the element.

### `[Parser] @for has at most three sections, separated by ";": write its aliases in the third one, separated by ",", e.g. 'i = $index, c = $count'.`

- **Cause:** A @for with a fourth section, as in track item; i = $index; c = $count: it would be ignored, its aliases with it.
- **Fix:** Write the aliases in the third section, separated by commas: track item; i = $index, c = $count.

### `[Parser] 'FirstAssignment' is not allowed inside template expressions.`

- **Cause:** A construct forbidden in expressions. The same message names the others: 'new', function expressions, 'ThisKeyword', 'RegularExpressionLiteral', 'CommaToken'.
- **Fix:** Move the logic into a method or a computed signal of the class.

### `[Parser] A cast with 'as' only closes a whole interpolation or an argument of a call, e.g. { value() as string }, { format(value() as Date) } or (click)="select($event as MouseEvent)".`

- **Cause:** A cast of something that is not an argument of a call: { (item as Row).id }, { a + (b as number) }, [value as Row].
- **Fix:** Cast the whole interpolation or an argument ({ item as Row }, { show(item as Row) }), or type the value in the class.

### `[Parser] 'let i' is not a valid alias identifier.`

- **Cause:** An alias of @for written with let.
- **Fix:** Write the alias as index = $index.

### `[Parser] <input> declares more than one element ref (#first, #second): an element has a single name`

- **Cause:** Two element refs on the same element.
- **Fix:** Keep one name per element.

### `[Parser] <div> cannot declare #panel: its structural directives may not render it. Declare the ref on an element inside it, whose content is a scope of its own`

- **Cause:** An element ref on an element a structural directive is applied to, directly or by a conditional binding.
- **Fix:** Declare it on an element inside, or render the element with an @if and declare the variable inside the block.

### `[Parser] '2fields' is not a valid name for an element ref: it must be an identifier.`

- **Cause:** An element ref named by something other than an identifier; 'root' is reserved in templates is reported for root, $event and the names starting with __ or $$.
- **Fix:** Use an identifier the generated code does not reserve.

### `[Parser] '2total' is not a valid name for a @let: it must be an identifier.`

- **Cause:** A @let named by something other than an identifier; 'root' is reserved in templates is reported for root, $event and the names starting with __ or $$.
- **Fix:** Use an identifier the generated code does not reserve.

### `[Parser] The content of a <template> is static HTML, which the code using the template clones: it cannot interpolate values, render blocks or declare templates. Declare a template with <template name(…)> and render it with @render to bind values`

- **Cause:** An interpolation, a block or the declaration of a template in the content of a standard <template> element, one declaring no name with its parameters (`<template row>` without parentheses is one too, with the attribute row): its content is cloned by code, and nothing in it could react.
- **Fix:** Declare a template with a name and its parameters, <template row(item: Item)>, and render it with @render, or keep the content static.

### `[Parser] <b> is in the content of a <template>, static HTML which the code using the template clones: it takes only static attributes`

- **Cause:** An element in the content of a standard <template> element binds an attribute to an expression, toggles a class, listens to an event, declares an element ref or applies a directive.
- **Fix:** Write only static attributes in the content, or declare a template with a name and its parameters and render it with @render.

### `[Parser] A <template> cannot declare a shadow root with "shadowrootmode": the server writes the shadow root of each component`

- **Cause:** A standard <template> element with shadowrootmode, shadowrootclonable, shadowrootdelegatesfocus or shadowrootserializable.
- **Fix:** Remove the attribute: a component has its own shadow root, written by the server when it renders it.

### `[Generator] <my-list> cannot receive the template "row" as content: a structural directive is applied to it, whose content is a scope of its own. Apply the directive to an element wrapping it`

- **Cause:** A template declared among the children of a component a structural directive is applied to.
- **Fix:** Apply the structural directive to an element wrapping the component, or pass the template as the value of an input.

### `[TypeChecker] <user-list> reads no content template named "rwo": UserListComponent reads row (@Query.contentTemplate)`

- **Cause:** A <template> among the children of a component under a name none of its content template queries reads. The message lists the names it reads.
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

### `[Parser] @loading must follow the block of a @defer`

- **Cause:** A @loading or an @error (`@error must follow the block of a @defer`) not right after a @defer or one of the blocks following it.
- **Fix:** Write it right after the @defer: @defer (idle) { … } @loading { … } @error (error) { … }.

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

### `[TypeChecker] @client is only for a project rendering on the server: declare "ssr" in its xaendar.json, or remove the block`

- **Cause:** A @client or a @hydrate in a project without ssr in xaendar.json: they only mean something for a page rendered on the server.
- **Fix:** Remove the block, keeping its content, or declare ssr in xaendar.json.

### `The ssr option of XCard is only for a project rendering on the server: declare "ssr" in its xaendar.json, or remove the option - <path>`

- **Cause:** The ssr option of @WebComponent in a project without ssr in xaendar.json: it only means something for a page rendered on the server.
- **Fix:** Remove the option, or declare ssr in xaendar.json.

### `[Parser] A type argument cannot be empty`

- **Cause:** An empty type argument between two commas: <Row,, number>.
- **Fix:** Remove the extra comma, or write the type.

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

### `[TypeChecker] Required property "name" of <x-card> must always be bound: bind it in every branch of its conditional binding, including an @else or @default one, or outside of it.`

- **Cause:** A required input bound only in some branches.
- **Fix:** Add an @else or @default branch binding it, or bind it outside the condition.

### `[TypeChecker] Binding onclick writes code the browser runs from a value of the application: listen to the click event instead, or set "security": { "rejectUnsafeBindings": false } in xaendar.json to allow it.`

- **Cause:** An expression bound to an event handler attribute (any name starting with on, attr. included), or to srcdoc (`… writes a document the browser runs …`), outside the inputs of a component. The same message family covers `Binding sandbox sets a restriction of the <iframe> …` (sandbox, allow, allowfullscreen, referrerpolicy, csp, credentialless of an <iframe>), `Binding attributeName chooses the attribute the animation writes …` and `Binding to writes into href a value of the application …` (SVG animations), `Binding http-equiv chooses the pragma of the <meta> …` and `Binding content writes the page a refresh of the <meta> goes to …`.
- **Fix:** Listen with (event)="…", load a page with src, or write the attribute statically (choose between elements with @if); allow it in xaendar.json only for a value the application controls.

### `@HostAttribute('sandbox') on <iframe> sets a restriction of the <iframe> from a value of the application, which the browser applies only to the page it loads next: write it as a static attribute, or set "security": { "rejectUnsafeBindings": false } in xaendar.json to allow it.`

- **Cause:** Thrown at run time by a @HostAttribute writing an attribute the template type-check would reject: `@HostAttribute('onclick')`/`('srcdoc')` throw when the class is declared, element-dependent ones (iframe restrictions, SVG animation of href, meta refresh) when the directive or component starts on that element. Uses the `security` of the project (`__XAENDAR_SECURITY__`).
- **Fix:** Write the attribute in the template, or listen with @HostListener.

### `Xaendar: the URL bound to href runs code (javascript:alert(1)): href is left out, as "security": { "urls": "remove" } in xaendar.json asks.`

- **Cause:** With `"security": { "urls": "remove" }` (the default), a javascript:, vbscript: or non-media data: URL bound to an attribute holding URLs (href, src, every image of srcset, every URL of ping…), in a template or a @HostAttribute, in the browser or on the server: the attribute is left out, the warning written in development only.
- **Fix:** Bind a URL of the application, or mark one it builds with trustUrl().

### `Xaendar: the URL bound to src loads a resource from an origin the application does not trust (https://videos.example.net/embed/42): src is left out, as "security": { "resourceUrls": "remove" } in xaendar.json asks.`

- **Cause:** With `"security": { "resourceUrls": "remove" }` (the default), an absolute URL bound to an attribute loading a resource (<iframe>/<embed>/<frame> src, <object> data/codebase, <link>/<base> href) whose origin is not in trustedOrigins: the attribute is left out, the warning written in development only.
- **Fix:** Add the origin to "trustedOrigins" (as URL.origin writes it), or mark the URL with trustResourceUrl().

### `Xaendar: the URL bound to href runs code (javascript:alert(1)): it is written as it is. Bind a URL of the application, or mark it with trustUrl() when the application trusts it, or set "security": { "urls": "remove" } in xaendar.json to leave it out.`

- **Cause:** With `"security": { "urls": "warn" }`, a javascript:, vbscript: or non-media data: URL bound to an attribute holding URLs (href, src, every image of srcset, every URL of ping…), in a template or a @HostAttribute, in the browser or on the server. With "remove" the attribute is left out (`… is left out, as "security": { "urls": "remove" } …`, in development only).
- **Fix:** Bind a URL of the application, mark one it builds with trustUrl(), or set "urls": "remove".

### `Xaendar: the URL bound to src loads a resource from an origin the application does not trust (https://videos.example.net/embed/42): it is written as it is. Bind a URL of the application, add its origin to "trustedOrigins", or mark it with trustResourceUrl() when the application trusts it, or set "security": { "resourceUrls": "remove" } in xaendar.json to leave it out.`

- **Cause:** With `"security": { "resourceUrls": "warn" }`, an absolute URL bound to an attribute loading a resource (<iframe>/<embed>/<frame> src, <object> data/codebase, <link>/<base> href) whose origin is not in trustedOrigins.
- **Fix:** Add the origin to "trustedOrigins" (as URL.origin writes it), mark the URL with trustResourceUrl(), or set "resourceUrls": "remove".

### `"trustedOrigins" of the security of xaendar.json lists cdn.example.com, which is not an origin: write its scheme, its host and its port, if any, as https://cdn.example.com`

- **Cause:** A trustedOrigins entry without scheme, or with a path, query or fragment; the build fails.
- **Fix:** Write `https://cdn.example.com`, `http://localhost:8080`.

### `The allowAttributes of the sanitizer list onclick, keeping an attribute the browser runs (on*, srcdoc): render a trusted HTML with trustHtml(), or with a sanitizer of the application, instead`

- **Cause:** Options of @@innerHtml/sanitizeHtml keeping what always runs code: on*/srcdoc in allowAttributes (also `The allowElements of the sanitizer list script…` for script, base, meta, and `The urlSchemes of the sanitizer list javascript…`).
- **Fix:** Render trusted HTML with trustHtml(), or pass a sanitizer such as DOMPurify.

### `@@innerHtml is applied to an <article> the template gives content: the HTML replaces it, write the element empty, e.g. <article @@innerHtml(html="{ html }") />`

- **Cause:** In development, an element applying @@innerHtml that the template gives content: the directive writes its HTML before the children render, and the next HTML replaces them.
- **Fix:** Write the element empty, and put a fallback in the HTML itself.

### `'valuechange' is not an event of <ex-quantity-picker>: the listener hears it only when it is dispatched on the element, or bubbles up to it from its content (composed, to leave a shadow root). Set "strictEvents": false in xaendar.json to turn this warning off.`

- **Cause:** A warning, not an error: a listener for an event that is neither an output of the component nor an event of its element: a different case, a misspelled name, or an event bubbling up from the content of the element.
- **Fix:** Match the name of the accessor, letter by letter. For an event that bubbles up on purpose, keep the binding (narrow `$event` with `$event as CustomEvent<T>`), or set `"strictEvents": false` in xaendar.json.

### `[TypeChecker] [(value)] binds the input "value" and its event "valueChange", which XCounter does not both declare: declare a model with @Model, or an input and an event with these names.`

- **Cause:** A two-way binding on a component or directive with no input of that name, or no event of change: an @Property without @Model, an aliased model bound by the name of its property, or a misspelled name.
- **Fix:** Declare the input with @Model (or add an @Event named after the input followed by Change), or bind the model by its alias.

### `[TypeChecker] [(value)] binds a model of a component or of a directive: <input> is not a component imported in the template.`

- **Cause:** A two-way binding on a native element, or on a custom element of another library: they declare no model.
- **Fix:** Bind the attribute and listen to the event: (input)="setName(field.value)", and write the DOM property from a directive (patterns.md, Forms).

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

- **Cause:** x and attr.x on the same element (or one in a conditional binding) when x is not an input: both write the attribute. On a custom element of another library it reads "it is not a component imported in the template".
- **Fix:** Keep one of them.

### `Type 'string' does not satisfy the expected type 'number'.`

- **Cause:** A static value, always a string, bound to an input of another type.
- **Fix:** Bind an expression: count="{ 3 }", or let the attribute write the input (`@Property(0, { attribute: true })`), whose static value the component converts.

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

- **Cause:** A @for iterating a string, which would render a row per character.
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

### `'root.prices.coffee' is possibly 'undefined'.`

- **Cause:** The strict options of tsconfig.json, such as noUncheckedIndexedAccess, apply to templates too.
- **Fix:** Use ?. or ??, or a precise type.

### `Module '"<path>"' has no exported member 'Callout'.`

- **Cause:** An @import naming something the module does not export.
- **Fix:** Import it by its exact exported name; the default export is imported as default as name.

### `'title' is also a member of XCard: import it under another name (… as name), or rename the member.`

- **Cause:** A name the template imports is also a member of the component, inherited ones included: an expression reading it would be ambiguous.
- **Fix:** Import it under another name: @import { title as heading } from './utils.ts'.

### `[TypeChecker] "root" is reserved in templates: import it under another name (… as name).`

- **Cause:** A symbol imported as root, $event or a name starting with __, which the compiler uses for itself.
- **Fix:** Import it under another name with as.

### `[TypeChecker] "field" is read before the element it names is created: only an event handler can read an element ref declared after it`

- **Cause:** An interpolation, a binding, a condition, the iterable of a @for or an argument of a @render reading an element ref whose element comes after it in its scope.
- **Fix:** Move the element before the expression, or read the variable from an event handler, which runs once the template is rendered.

### `[TypeChecker] The track expression of a @for cannot read the element ref "field": it only reads the item of the @for and its implicit variables`

- **Cause:** An element ref read by the track expression of a @for.
- **Fix:** Track the item, a property of it, or $index.

### `Cannot redeclare block-scoped variable 'field'.`

- **Cause:** Two element refs or templates with the same name in the same scope, or one named like a variable of the enclosing @for.
- **Fix:** Rename one of them: a nested scope (a block, the row of a @for) can reuse the name.

### `Argument of type 'string' is not assignable to parameter of type '__Template<unknown[]>'.`

- **Cause:** A @render calling a name that is not a template declared in its scope or in an enclosing one, nor holds one: a member, an import or an element ref, rendered then as the template it should hold.
- **Fix:** Declare the template where the @render can see it, or call an expression whose value is a TemplateRef, e.g. @render row()(item) for a query or an input.

### `[TypeChecker] Template "row" is declared among HTML elements, and its content cannot be rendered among SVG elements: declare it in the namespace it is rendered in`

- **Cause:** A @render inside an <svg> (or a <math>) of a template declared among HTML elements, or the other way round: the content is created in the namespace of the declaration. The build reports it as [Generator] too.
- **Fix:** Declare the template in the namespace of its @render.

### `[TypeChecker] "field" is read by the template rendered by @render row before the element it names is created: render the template after the element, or read the ref from an event handler`

- **Cause:** The content of a template reads an element ref of an enclosing scope, outside of an event handler, and a @render of the template comes before the element of the ref.
- **Fix:** Move the @render after the element, or pass the value as an argument.

### `[TypeChecker] "total" is read before its @let: only an event handler can read a @let declared after it`

- **Cause:** An interpolation, a binding, a condition, the iterable of a @for, an argument of a @render or the value of a @let, its own included, reading a @let that comes after it in its scope.
- **Fix:** Move the @let before the expression, or read it from an event handler, which runs once the template is rendered.

### `[TypeChecker] "total" is read by the template rendered by @render row before its @let: render the template after the @let, or read it from an event handler`

- **Cause:** The content of a template reads a @let of an enclosing scope, outside of an event handler, and a @render of the template comes before the @let.
- **Fix:** Move the @render after the @let, or pass the value as an argument.

### `[TypeChecker] The track expression of a @for cannot read the @let "total": it only reads the item of the @for and its implicit variables`

- **Cause:** A @let read by the track expression of a @for.
- **Fix:** Track the item, a property of it, or $index.

### `'total' is a template variable, not a signal: remove the parentheses and read it as total, since the variables of a template (@for, @let, parameters of a template) hold their values`

- **Cause:** A @let called as a function: it holds its value, not a signal.
- **Fix:** Remove the parentheses: { total }. A @let whose value is a function is called as usual.

### `Expected 2 arguments, but got 1.`

- **Cause:** A @render passing fewer or more arguments than the template declares parameters: reported on the @render, or on the extra arguments.
- **Fix:** Pass one argument per parameter.

### `[TypeChecker] Property "name" needs a value: write name="…" or name="{ expression }". An attribute without a value is only valid on a native element, or on an input declaring attribute.`

- **Cause:** An input of a component or a directive written like a boolean attribute: <x-card name>.
- **Fix:** Give it a value: name="text" or name="{expression}". The form without a value is only for the attributes of native elements (<input disabled />), and for an input declaring `attribute` in `@Property` (`@Property(false, { attribute: true })`), whose bare attribute is `''`, `true` for a boolean.

### `@Property on name is written by the attribute "name", whose text cannot be converted from a default value that is not a boolean, a number or a string: give attribute a function converting it, e.g. attribute: value => new Date(value)`

- **Cause:** `attribute: true` (or a name) on an input whose default is `undefined`, `null`, an object, or a required input: the conversion of the text cannot be deduced. Thrown when the class is defined.
- **Fix:** Give `attribute` the conversion: `@Property<InputSignal<Date | null>>(null, { attribute: value => new Date(value) })`.

### `@Property on name is written by the attribute "name" and declares a transform: give attribute a function converting the text of the attribute into the value transform takes`

- **Cause:** `attribute: true` with a `transform`: the conversion deduced from the default would not give what `transform` takes.
- **Fix:** `attribute: value => …` returning the type `transform` takes.

### `@Property on name of TintDirective is written by the attribute "name": only a component hears its attributes, while the inputs of a directive are bound by the templates`

- **Cause:** `attribute` on an input of a directive (thrown when the directive is created).
- **Fix:** Remove it: the templates bind the inputs of a directive.

### `[TypeChecker] @@exList declares type arguments, but ListDirective is not generic.`

- **Cause:** Type arguments (@@exList<Row>(…), <ex-list(Row)>) on a directive or a component whose class has no type parameters.
- **Fix:** Remove them, or add the type parameters to the class.

### `[TypeChecker] @@exList declares 3 type arguments, but ListDirective has 2 type parameters (Item, Key).`

- **Cause:** More type arguments than the class has type parameters.
- **Fix:** Pass at most one argument per type parameter, in their order.

### `[TypeChecker] <div> declares type arguments, but only a WebComponent imported in the template can declare them.`

- **Cause:** Type arguments after the name of a native element or of a custom element of another library: <div(Row)>.
- **Fix:** Remove them: only the tags of imported generic components take type arguments.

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

- **Cause:** A styleUrl pointing to a missing file.
- **Fix:** Fix the path, relative to the file of the component.

### `<button> accepts no shadow root: CopyButton, extending it, renders no template and has no stylesheet, its content being the one its tag holds. Remove templateUrl - <path>`

- **Cause:** A customized built-in element declaring `templateUrl` or `styleUrl` on a tag that accepts no shadow root (`button`, `input`, `a`, `li`, `tr`…); a `styleUrl` without `templateUrl` on one that does is reported too (`The styleUrl option of XPanel styles its template, which it does not declare`).
- **Fix:** Remove the options: the component works on the native element through inputs, events, host bindings and host directives. To render a template, extend a tag accepting a shadow root (`div`, `span`, `section`…) or write an autonomous component.

### `CopyButton extends <button>, whose class is HTMLButtonElement, but its class extends customElementOf(HTMLInputElement): extend customElementOf(HTMLButtonElement) - <path>`

- **Cause:** The class of a customized built-in element does not extend the class of the tag its `extends` names (the browser would throw `Illegal constructor`); a class extending `customElementOf(…)` without `extends` gives `CopyButton extends customElementOf(HTMLButtonElement): declare the tag of the native element it extends with the extends option of @WebComponent`. An `extends` naming no native tag gives `The extends option of CopyButton names <buton>, which is not a native HTML element`.
- **Fix:** Extend `customElementOf` of the class of the tag (`CustomElement` for a tag whose class is `HTMLElement`), and declare `extends`.

### `The templateUrl option of XCard must be a string literal - <path>`

- **Cause:** A selector, templateUrl or styleUrl given as a constant, a template literal or a computed value, or a required option missing: the plugin reads them from the source code.
- **Fix:** Write the value as a string literal in the decorator.

### `The ssr option of XCard must be an object literal - <path>`

- **Cause:** The ssr option given as a variable: the plugin has to read it from the source code, to know whether the component renders only in the browser.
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

### `XCard must be declared in a file ending with .xd.component.ts - <path>`

- **Cause:** A class decorated with @WebComponent in a file that does not follow the component convention, so the plugin does not compile it.
- **Fix:** Move the class to a file ending with .xd.component.ts.

### `Unsupported stylesheet extension ".styl" for <path>.`

- **Cause:** A styleUrl that is not a .css, .scss, .sass or .less file, such as a Stylus stylesheet.
- **Fix:** Use CSS, Sass or Less.

### `The "sass" package is required to compile <path>: install it with "npm i -D sass".`

- **Cause:** A .scss or .sass stylesheet in a project that does not have the sass package; the same holds for a .less stylesheet without the less package. They are optional peer dependencies of @xaendar/build-tools.
- **Fix:** Install the package named in the message, with npm i -D sass or npm i -D less.

### `Failed to compile style - <path>`

- **Cause:** A stylesheet the plugin could not compile: the next line gives the reason, such as an error of Sass or Less, a missing package or an unsupported extension.
- **Fix:** Fix what the next line reports, in the stylesheet at the given path or in a file it imports.

### `Could not find the static block applying the decorators of class "MyAppRootComponent" in the transpiled output. Make sure @rolldown/plugin-babel with @babel/plugin-proposal-decorators runs before xaendarPlugin() in your Vite config.`

- **Cause:** The decorators were not compiled before the Xaendar plugin ran.
- **Fix:** Put the Babel plugin before xaendarPlugin().

### `Failed to compile component - <path>`

- **Cause:** In a build, a component that cannot be compiled: its errors are printed before this message.
- **Fix:** Fix the errors printed before it.

### `Error: Unable to resolve module path "./nope" for "Nope".`

- **Cause:** An @import whose path does not resolve: a relative path leading to no file or folder, a package that is not installed, or an alias that tsconfig.json does not declare.
- **Fix:** Fix the path, install the package, or declare the alias in the paths of tsconfig.json.

### `Error: <path> does not export render(url): export the function rendering a page on the server`

- **Cause:** The dev server rendering a page with an entry of the server that does not export render: the export removed or renamed.
- **Fix:** Export from the entry the function render(url), which returns the HTML of the page of a URL.

### `Error: <path>/other/card.xd.component.ts declares a component or a directive outside of <path>/src, the folder of the entry of @acme/ui.`

- **Cause:** xd build of a library whose program holds a component or a directive outside the folder of its entry: the package keeps the paths of the modules relative to that folder.
- **Fix:** Move the file under the folder of the entry (src/ by default).

### `Error: The selector "ui-card" of TileComponent is declared twice in @acme/ui.`

- **Cause:** xd build of a library with two components, or two directives, with the same selector.
- **Fix:** Rename one of them.

### `Error: card/card.xd.component#CardComponent: the type of one of its bindings reads Size from <path>/src/card/size, which a module of the library must export for the applications to read it.`

- **Cause:** xd build of a library with an input or an event whose type uses a name its module does not export (a type alias declared without export), or a file outside the library: the applications read the types from the declarations of the package.
- **Fix:** Export the type from its module.

### `Error: The manifest of @acme/ui 1.0.0 has the format 2, which this version of Xaendar does not read: update the Xaendar packages of the project.`

- **Cause:** A library built by a later version of Xaendar, whose xaendar-manifest.json has a format this version does not know.
- **Fix:** Update the Xaendar packages of the project, @xaendar/cli included.

### `Error: @acme/ui 1.0.0 was compiled by Xaendar 1.5.0, and needs @xaendar/core 1.5.0 or a later 1.x version: the project has 1.2.0.`

- **Cause:** A library compiled by a version of Xaendar later than the @xaendar/core of the project, or by another major version: its compiled code calls the internal helpers of that version.
- **Fix:** Update @xaendar/core (and the other Xaendar packages) to that version or a later one of the same major version, or install a version of the library compiled for the major version of the project.

### `Error: Cannot read the manifest of @acme/ui, <path>/xaendar-manifest.json: SyntaxError: …`

- **Cause:** The xaendar-manifest.json of a library is missing or damaged.
- **Fix:** Install the package again.

### `Error: The manifest of @acme/ui, <path>/xaendar-manifest.json, is not one Xaendar writes: card/card.xd.component#Card has the input x'+y+'. Build the library again with xd build.`

- **Cause:** A xaendar-manifest.json edited by hand or written by another tool: a class name or an input property that is not a JavaScript name, a selector, input or event holding a character no template name holds, a module or declaration file outside the package, a manifest naming another package, or an export without declaration. The compiled code writes these names as they are, so a manifest holding them could write code into the application.
- **Fix:** Build the library again with xd build; if it comes from a package of someone else, do not use that version.

### `Error: The manifest of @acme/ui, ../ui/xaendar-manifest.json, is not a file of the package: write xaendar.manifest of its package.json as a path inside it, e.g. ./xaendar-manifest.json`

- **Cause:** The xaendar.manifest of the package.json of a library points outside the package, or is not a ./ path.
- **Fix:** Point it at ./xaendar-manifest.json, as xd build writes it.

### `Selector "ui-card" of component "CardComponent" - <path> is already used by a component of @acme/ui. Custom element names must be unique.`

- **Cause:** A component of the project declares a selector that a library it depends on defines, also one the library uses without exporting it. A directive gets the same message, ending with Directive selectors must be unique.
- **Fix:** Rename the selector, ideally with a prefix of the project.

## Runtime

### `<acme-button> is AcmeButton globally, while the template imports LegacyButton: write it with the name of a scope holding LegacyButton (createScope), e.g. <legacy:acme-button>, or import the class defined globally`

- **Cause:** An error in development: the template uses without a scope a class whose name another class holds globally (another library, or another version loaded first).
- **Fix:** Write the tag with a scope holding the imported class, or import the global one.

### `<acme-button> is already defined by AcmeButton: AcmeButton is not defined globally, use it through a scope (createScope)`

- **Cause:** A warning in development: a second class declares a selector already taken (two versions of a library).
- **Fix:** Create a scope holding it and write the name of the scope before its tag.

### `Error: createScope('legacy') needs the scoped custom element registries, which this browser lacks: load the polyfill @webcomponents/scoped-custom-element-registry before the application`

- **Cause:** A browser older than Safari 26, Chrome/Edge 146 or Firefox 159.
- **Fix:** Load the polyfill first, or keep one version of each library.

### `Error: AcmeButton is not an element of scope "legacy": add it to the elements of createScope('legacy', …)`

- **Cause:** createComponent received a scope not holding the component.
- **Fix:** Add the class to the elements of the scope, or leave out scope.

### `XCard does not seem to have a Render Function`

- **Cause:** The component did not compile, or the class is a subclass without its own @WebComponent.
- **Fix:** Look for the compiler message printed before it.

### `ReferenceError: Signal is not defined`

- **Cause:** loadSignals() did not run before @xaendar/core was loaded.
- **Fix:** Call it in a module loaded before the application.

### `Error: No directive registered for selector "exTint"`

- **Cause:** The template imports the directive, but its module was never loaded at runtime.
- **Fix:** Import the module in the template with @import (not @import lazy), or load it before the template is rendered.

### `Error: Directive TintDirective registered for selector "exTint" is not a StructuralDirective`

- **Cause:** A custom directive applied with *, or a structural one with @@.
- **Fix:** Use @@ for CustomDirective and * for StructuralDirective.

### `Error: Selector "exTint" is already used by directive TintDirective`

- **Cause:** Two directive classes registered with the same selector.
- **Fix:** Rename one of them.

### `Error: No template named 'row' is passed as content to <my-list>, as its required content template query needs`

- **Cause:** A @Query.contentTemplateRequired read while no <template row(…)> is declared among the children of the element of the component.
- **Fix:** Declare the template among the children of the element, or use @Query.contentTemplate, which holds null without one.

### `Error: <my-card> is an interactive component a static one renders, which hydrates by itself in the browser: it cannot receive templates as content`

- **Cause:** A static component passes a template as content to an interactive component, which hydrates by itself in the browser, without the template of the static one.
- **Fix:** Declare the template in the interactive component, or make the component passing it interactive.

### `Error: No element matches the required query 'input' of <x-search>`

- **Cause:** A @Query.required was read while no element of the shadow root matched it: before the render (in onInit, in an effect created there, in the template), or while the element was not in the template.
- **Fix:** Read it from afterRender on, in event handlers or in a computed signal read from them. If the element is not always there, use @Query.

### `Error: The required input "name" of ProfileComponent is not bound by a group without condition of createComponent`

- **Cause:** createComponent creating a component, or applying a directive, without binding a @Property.required input in a group without condition: a group with a condition does not bind it whatever happens.
- **Fix:** Bind the input in a group without condition.

### `Error: The required input "name" of ProfileComponent is not bound by the inputs of renderToString`

- **Cause:** renderToString rendering a component without a @Property.required input among its inputs.
- **Fix:** Pass the input among the inputs of renderToString.

### `Error: "userId" is the property of an input of ProfileComponent declaring an alias: bind it by its alias`

- **Cause:** createComponent or renderToString binding an input by the name of its property, while the input declares an alias: code outside the class binds an input by the name the templates use.
- **Fix:** Bind the input by its alias.

### `Error: CardComponent does not declare a property named "hedaing"`

- **Cause:** An input set on a component already constructed, or on a directive, that it does not declare: a name in the properties of createComponent or the inputs of renderToString that is neither an input (by the name the templates bind it with) nor an input a host directive exposes, e.g. a misspelled input or a member that is not an input; the types accept it, since they cannot see the exposures. Templates and code outside them go through the same check.
- **Fix:** Use the name of an input or of an exposed input; set any other member on the element itself.

### `Error: No element matches the required content query '[header]' of <x-card>`

- **Cause:** A @Query.contentRequired was read while no element of the content matched it: before the parent passed its content, afterRender included, or while the element was not passed.
- **Fix:** Read it in event handlers. If the content is optional, or to follow it as it arrives, use @Query.content.

### `Error: @HostAttribute('style.width.foo') sets width in "foo", which is not a unit of CSS: write one of them, e.g. px, rem, %, vh`

- **Cause:** A @HostAttribute of a style property whose unit is not one of CSS. Thrown when the class is defined.
- **Fix:** Write a unit of CSS in lowercase: @HostAttribute('style.width.px').

### `Error: @HostAttribute('class.on') on second binds the class on, which another member binds already`

- **Cause:** Two members of a class, or of the classes it extends, binding the same class, style property or string of class/style with @HostAttribute. Thrown when the class is defined.
- **Fix:** Bind each class and property with one member, computing its value in a getter.

### `Error: @HostAttribute('class.') names no class`

- **Cause:** A @HostAttribute with class. and no class after it. Thrown when the class is defined, as soon as its module is imported; an empty name throws @HostAttribute('') names no attribute.
- **Fix:** Name the attribute, or the class after class.: @HostAttribute('class.on').

### `Error: @HostListener('') names no event`

- **Cause:** A @HostListener with an empty name, or with nothing after window: or document:. Thrown when the class is defined.
- **Fix:** Name the event: @HostListener('click'), @HostListener('window:resize').

### `Error: @HostListener('keydown.ctrl.s'): "ctrl" is not a modifier of the key event "keydown.ctrl.s": alt, control, meta, shift or code`

- **Cause:** A @HostListener on a key event naming a part that is not a modifier, no key (`keydown.`: The key event "keydown." names no key…) or a modifier twice (names "shift" twice). Thrown when the class is defined; the name after the prefix is checked (`document:keydown.ctrl.s` reports keydown.ctrl.s).
- **Fix:** Use `alt`, `control`, `meta`, `shift`, `code` once each, then the key: @HostListener('document:keydown.control.s').

### `Error: @HostAttribute('role') cannot decorate the static member defaultRole`

- **Cause:** A @HostAttribute on a static field, getter or accessor: the host element belongs to an instance.
- **Fix:** Decorate an instance member, which may read the static one.

### `Error: @HostListener('click') cannot decorate the static method handle`

- **Cause:** A @HostListener on a static method: the host element belongs to an instance.
- **Fix:** Decorate an instance method.

### `NotSupportedError: Failed to execute 'define' on 'CustomElementRegistry': the name "x-card" has already been used with this registry`

- **Cause:** Two classes defined with the same selector at runtime.
- **Fix:** Rename one of them.

### `NotSupportedError: Failed to execute 'attachShadow' on 'Element': Shadow root cannot be created on a host which already hosts a shadow tree.`

- **Cause:** attachShadow called by a component, which already has an open shadow root.
- **Fix:** Use this.shadowRoot.

### `@import rules are not allowed here.`

- **Cause:** A browser warning: a component stylesheet is a constructed stylesheet, which drops the @import rules of a .css file.
- **Fix:** Put every rule in the CSS file of the component, or use Sass or Less, whose imports are resolved at build time.

### `ReferenceError: Element ref "field" is read before the element it names is rendered`

- **Cause:** An event handler run while the template is still being rendered, for an event a child component emits from its onInit, reading an element ref whose element is not created yet.
- **Fix:** Emit the event after the render (afterRender), or read the variable later.

### `ReferenceError: @let "total" is read before its declaration is rendered`

- **Cause:** An event handler run while the template is still being rendered, for an event a child component emits from its onInit, reading a @let the render has not reached yet.
- **Fix:** Emit the event after the render (afterRender), or read the @let later.

### `Error: ToastComponent does not seem to be decorated with @WebComponent`

- **Cause:** createComponent, or @Query(Class), given a class that is not decorated with @WebComponent itself: a base class, or a subclass of a component without its own decorator.
- **Fix:** Pass the decorated class, or decorate the subclass with its own @WebComponent.

### `Error: Property "level" is bound by more than one group`

- **Cause:** createComponent with the same input in two groups of properties: the first group to stop holding would reset it while the other still binds it.
- **Fix:** Bind it in one group, with a getter choosing the value: { level: () => this.urgent() ? 'urgent' : 'info' }.

### `Error: Directive ParityDirective is not a CustomDirective`

- **Cause:** A structural directive in the directives of createComponent: there is no template to render or not.
- **Fix:** Pass custom directives only; decide whether to create the component in code.

### `Error: Directive TipDirective is applied more than once on <x-card>: it is already a host directive of the component`

- **Cause:** A template (@@tip) or createComponent applying a directive the component already declares in hostDirectives.
- **Fix:** Bind the inputs the component exposes for its host directive instead of applying the directive again.

### `Error: XCard declares the host directive TipDirective more than once`

- **Cause:** The same directive listed twice in hostDirectives, or listed by the component and by a class it extends, whose host directives it inherits. Reported by the build, thrown when the class is registered.
- **Fix:** List it once: drop it from the subclass, which already has the one of its parent.

### `Error: TipDirective does not declare an input named "text"`

- **Cause:** A name in the properties of a host directive that is not the name one of its inputs is bound with (its alias, when it declares one); does not declare an event named "…" is the same for events. Reported by the build, thrown when the class is registered.
- **Fix:** Use the name the templates bind the input with; rename it on the component with { name, alias }.

### `Error: XCard already has an input named "hint", which TipDirective cannot expose`

- **Cause:** An exposed input of a host directive named like an input of the component (or of a class it extends) or like an input another host directive exposes, the ones of its parent included; already has an event named "…" is the same for an exposed event named like an event of the component or another exposed event. Reported by the build, thrown when the class is registered.
- **Fix:** Expose it under another name: { name: 'text', alias: 'tipText' }.

### `Error: XCard already has a member named "label", which TipDirective cannot expose as an input`

- **Cause:** An exposed input named like a field, a getter, a method or an accessor of the component, of a class it extends or of HTMLElement (`title`, `id`…): the component gets an accessor named after each exposed input, which would hide the member or be hidden by it. Reported by the build; thrown when the class is registered, or for a field when an element of the class first connects.
- **Fix:** Expose it under another name, or rename the member.

### `Error: Invalid symbol for InputSignal set method`

- **Cause:** set called on an InputSignal through a cast: inputs are written only by the bindings of the parent.
- **Fix:** For a value the component changes too, copy the input into a local signal in an effect, and write the local one.

### `ReferenceError: HTMLElement is not defined`

- **Cause:** On the server, a module of @xaendar/core or of a component evaluated before loadServerDom(): imported statically by the entry, or before the call.
- **Fix:** Call loadSignals() and loadServerDom() first in the entry of the server, and import @xaendar/ssr and the components afterwards, with import().

### `ReferenceError: document is not defined`

- **Cause:** On the server, the constructor, a field initializer or onInit of a component reading document (or window), or a module reading it when evaluated: the server DOM has no document.
- **Fix:** Check typeof document first, or move the code to an effect or to afterRender, which only run in the browser.

### `Error: ProductPageComponent is not defined: decorate it with @WebComponent, and install the server DOM with loadServerDom() before importing its module`

- **Cause:** renderToString() received a class the server does not define as a custom element: a class without @WebComponent.
- **Fix:** Decorate the class with @WebComponent.

### `Error: ProductPageComponent has no template compiled for the server: build its module with the Vite plugin of @xaendar/build-tools in the server environment`

- **Cause:** The module of the component was built without the server rendering of the Vite plugin, so it registered no template for the server: the plugin without its ssr option, Vite without the plugin, or a spec run by xd test, which compiles the templates for the browser.
- **Fix:** Declare ssr in xaendar.json, or pass ssr to xaendarPlugin(). Check the server rendering with xd start or xd prerender, not in a spec.

### `Error: dist/server/entry-server.js does not export render(url): export the function rendering a page on the server from src/entry-server.ts`

- **Cause:** npm run serve with a build whose entry of the server does not export render: the export removed or renamed, and the project built without running xd start or xd prerender, which report it.
- **Fix:** Export from src/entry-server.ts the function render(url), which returns the HTML of the page of a URL, then build the project again.

### `Error: inputs.product.onSave is a function, which cannot be written into the HTML: pass the data it is built from, and build it in the component`

- **Cause:** renderToString() received an input, or a value of the transfer state, that is a function or a symbol: the HTML carries data only.
- **Fix:** Pass the data the function is built from, and build it in the component, which runs on the server and in the browser.

### `Error: inputs.price is an instance of Money, which cannot be written into the HTML: pass a plain object, an array, a Date, a Map or a Set`

- **Cause:** renderToString() received an input, or a value of the transfer state, that is an instance of a class other than Date, Map and Set: the browser could not build it again from the HTML.
- **Fix:** Pass its data as a plain object, and build the instance in the component.

### `Error: inputs.category contains itself, which cannot be written into the HTML`

- **Cause:** renderToString() received an input, or a value of the transfer state, holding an object that contains itself, such as a tree whose nodes point to their parent.
- **Fix:** Pass the data without the cycle, such as the ids of the parents, and link the objects again in the component.

## Signals

### `Circular dependency detected while computing a Computed signal`

- **Cause:** A computed signal reading itself, directly or through others.
- **Fix:** Break the cycle with a writable signal.

### `Cannot set value while signals are frozen`

- **Cause:** A signal written, or read (Cannot get value…), inside watched, unwatched or Watcher.notify.
- **Fix:** Defer the work with queueMicrotask.

### `Cannot unwatch a signal that is not being watched`

- **Cause:** Watcher.unwatch called with a signal the watcher does not watch, as one already unwatched.
- **Fix:** Unwatch only the signals the watcher watches: Signal.subtle.introspectSources(watcher) lists them.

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

### `✖  Invalid style "styl" in <path>: use one of css, scss, sass, less.`

- **Cause:** xd generate component found, in the nearest xaendar.json, a generate.components.style that is not one of the formats the plugin compiles.
- **Fix:** Set it to css, scss, sass or less, or remove it to get CSS.

### `✖  The project does not render on the server: declare "ssr": { "entry": "src/entry-server" } in its xaendar.json.`

- **Cause:** xd prerender in a project whose xaendar.json declares no ssr.
- **Fix:** Declare the entry of the server in the ssr of xaendar.json, as xd new --ssr does.

### `✖  Invalid ssr entry "src/entry-server.ts" in xaendar.json: write it without extension.`

- **Cause:** xd start, xd build, xd test or xd prerender in a project whose xaendar.json writes the entry of ssr with the extension of its file.
- **Fix:** Remove the extension: "entry": "src/entry-server".

### `✖  src/entry-server does not export render(url): export the function rendering a page on the server.`

- **Cause:** xd prerender with an entry of the server that does not export render: the export removed or renamed.
- **Fix:** Export from the entry the function render(url), which returns the HTML of the page of a URL.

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

- **Cause:** xd add library with a tsconfig.json holding comments or trailing commas: the command writes nothing.
- **Fix:** Add the paths printed after the message to compilerOptions.paths, then run the command again.

### `✖  No workspace holds <path>: create one with xd generate library @acme/ui.`

- **Cause:** xd generate component --library outside of any project.
- **Fix:** Run it inside the workspace, or leave --library out.

### `✖  No library "ui" in the libs of <path>/xaendar.json.`

- **Cause:** xd generate component --library or xd build with a name that is neither the name of the package nor the folder of a library of the libs.
- **Fix:** Use the key of the library in libs (@acme/ui) or the name of its folder (ui).

### `✖  No workspace holds <path>: xd build ui builds a library of a workspace.`

- **Cause:** xd build with the name of a library, outside of a workspace.
- **Fix:** Run it inside the workspace, or run xd build alone to build the project.

### `✖  @acme/ui depends on itself, through the libraries of the workspace it depends on: a library is built after the ones it depends on.`

- **Cause:** xd build of libraries of a workspace depending on each other, through the dependencies or the peerDependencies of their package.json: none can be built first.
- **Fix:** Move what they share into a library both depend on.

### `The styleUrl option of X must be a string literal, or an array literal of string literals`

- **Cause:** `styleUrl` given as a constant, a shorthand or another expression: the build reads it from the source code. Also `… lists no stylesheet` (empty array), `… must list string literals`, `… lists ./a.css twice`.
- **Fix:** `styleUrl: './x.css'` or `styleUrl: ['../../styles/base.css', './x.css']`, each path once.

### `The library @acme/ui declares "styles" in xaendar.json: only the project has styles every component adopts.`

- **Cause:** `styles` inside an entry of `libs`.
- **Fix:** Remove it: list the shared stylesheet in the `styleUrl` of the components of the library, or `@use` it in Sass. The project's `styles` never reach the components of a library.
