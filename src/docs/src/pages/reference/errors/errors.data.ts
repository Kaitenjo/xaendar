import type { Messages } from '../../../core/i18n/messages';

/**
 * Where an error comes from.
 */
export type ErrorPhase = 'Lexer' | 'Parser' | 'TypeChecker' | 'Generator' | 'Build' | 'Runtime' | 'Signals' | 'CLI';

/**
 * A message produced by the compiler, the build, the runtime or the CLI.
 */
export type ErrorEntry = {
  /**
   * Where the message comes from.
   */
  readonly phase: ErrorPhase;
  /**
   * The message, as printed; positions and paths are left out. It is also the key of the texts
   * explaining it (cause and fix) in the `errors` texts.
   */
  readonly message: keyof Messages['errors'];
  /**
   * The path of the page discussing it.
   */
  readonly page: string;
};

/**
 * The messages documented in the site, each observed while writing it.
 */
export const ERRORS: readonly ErrorEntry[] = [
  {
    phase: 'Lexer',
    message: '[Lexer] Unknown flow-control keyword',
    page: 'templates/overview'
  },
  {
    phase: 'Lexer',
    message: "[Lexer] Comment never closed: '<!--' without '-->'",
    page: 'templates/overview'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] Unexpected end of the template: a tag, an interpolation or an @import is not closed',
    page: 'templates/overview'
  },
  {
    phase: 'Lexer',
    message: "[Lexer] Unexpected character 'p' after '/': expected '>' to close self-closing tag",
    page: 'templates/overview'
  },
  {
    phase: 'Lexer',
    message: "[Lexer] Attribute value must start with double quotes '\"'",
    page: 'templates/overview'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] An attribute is written with its name, name="{ … }": the ones of an object cannot be written together',
    page: 'templates/binding'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] A listener makes one call: do the rest in a method',
    page: 'templates/events'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] The value of a listener ends with its call: write \'"\' right after the \')\'',
    page: 'templates/events'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] A listener is a call, not an arrow function: write the call alone, e.g. (click)="save()"',
    page: 'templates/events'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] A listener cannot call a method with ?.(: write a method that does it',
    page: 'templates/events'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] A listener cannot start with a parenthesis: write a method that does it',
    page: 'templates/events'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] Event handler cannot be empty',
    page: 'templates/events'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] (click)="save" calls no method: write a call, e.g. (click)="save()"',
    page: 'templates/events'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] No spaces are allowed in event handler name',
    page: 'templates/events'
  },
  {
    phase: 'Parser',
    message: '[Parser] "ctrl" is not a modifier of the key event "keydown.ctrl.s": alt, control, meta, shift or code',
    page: 'templates/events'
  },
  {
    phase: 'Parser',
    message: '[Parser] The key event "keydown." names no key: write it after the last dot, e.g. keydown.enter',
    page: 'templates/events'
  },
  {
    phase: 'Parser',
    message: '[Parser] The key event "keydown.shift.shift.a" names "shift" twice',
    page: 'templates/events'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] Expected { after @import',
    page: 'templates/imports'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] The path of an @import ends on its line: close its quote before the line break',
    page: 'templates/imports'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] The path of an @import holds an escape a module rejects: write \\x with two hexadecimal digits, \\u with four or a code point between braces, and no octal escape but \\0 before no other digit',
    page: 'templates/imports'
  },
  {
    phase: 'Parser',
    message: "[Parser] 'class' is not a valid name for an import: it must be an identifier, e.g. { default as Card }",
    page: 'templates/imports'
  },
  {
    phase: 'Parser',
    message: "[Parser] 'Card' is already imported: import it once, or give this import another name with as, e.g. { Card as other }",
    page: 'templates/imports'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] Directives cannot be declared inside another directive',
    page: 'directives/conditional'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] The properties of a structural directive cannot be bound conditionally',
    page: 'directives/structural'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] Structural directives cannot listen to events: they hold no element to dispatch them on',
    page: 'directives/structural'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] An element ref takes no value: write #name, which names the element it is declared on',
    page: 'templates/element-refs'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] An element ref names the element whatever branch is selected: declare #name among the bindings of the tag, outside of its conditional bindings',
    page: 'templates/element-refs'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] An element ref is just #name, without parentheses',
    page: 'templates/element-refs'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] @render calls a template by its name, followed by its arguments in parentheses, e.g. @render row(item), or an expression whose value is a template, e.g. @render row()(item)',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] @let declares a name and its value, ending with a semicolon, e.g. @let address = user().address;',
    page: 'templates/let'
  },
  {
    phase: 'Parser',
    message: '[Parser] Expected closing tag div while file is over',
    page: 'templates/overview'
  },
  {
    phase: 'Parser',
    message: '[Parser] <br> is a void element, which holds no content: close it with />, as <br />',
    page: 'templates/overview'
  },
  {
    phase: 'Parser',
    message: '[Parser] Expected closing tag div, found DIV',
    page: 'templates/overview'
  },
  {
    phase: 'Parser',
    message: '[Parser] </span> closes no element: no <span> is open where it is written',
    page: 'templates/overview'
  },
  {
    phase: 'Parser',
    message: "[Parser] '}' closes the block holding <p>, which is still open: write </p> before it, or the brace as text, &rbrace; or { '}' }",
    page: 'templates/overview'
  },
  {
    phase: 'Parser',
    message: "[Parser] 'field' is declared twice in the same scope, as an element ref and as a @let: give one of them another name.",
    page: 'templates/element-refs'
  },
  {
    phase: 'Parser',
    message: '[Parser] @else must follow the block of an @if or of an @else if',
    page: 'templates/if'
  },
  {
    phase: 'Parser',
    message: '[Parser] @case must be written inside the braces of a @switch',
    page: 'templates/switch'
  },
  {
    phase: 'Parser',
    message: '[Parser] Attribute "title" is bound more than once on <p>',
    page: 'templates/conditional-bindings'
  },
  {
    phase: 'Parser',
    message: '[Parser] Class "on" is bound more than once on <p>',
    page: 'templates/binding'
  },
  {
    phase: 'Parser',
    message: '[Parser] class.on toggles the class by the value of an expression: class.on="{expression}"',
    page: 'templates/binding'
  },
  {
    phase: 'Parser',
    message: '[Parser] class.on cannot be bound inside a directive: bind it on the element',
    page: 'templates/binding'
  },
  {
    phase: 'Parser',
    message: '[Parser] Part "on" is bound more than once on <p>',
    page: 'templates/binding'
  },
  {
    phase: 'Parser',
    message: '[Parser] part.on exposes the part by the value of an expression: part.on="{expression}"',
    page: 'templates/binding'
  },
  {
    phase: 'Parser',
    message: '[Parser] part.a:b names no part: write part. followed by one name, without whitespace, comma nor colon, e.g. part.selected="{ expression }"',
    page: 'templates/binding'
  },
  {
    phase: 'Parser',
    message: '[Parser] part.on cannot be bound inside a directive: bind it on the element',
    page: 'templates/binding'
  },
  {
    phase: 'Parser',
    message: '[Parser] Directive "exTint" is applied more than once on <p>',
    page: 'directives/custom'
  },
  {
    phase: 'Parser',
    message: "[Parser] 'user(); as u' must be a single expression, got '; as u' after 'user()'.",
    page: 'templates/expressions'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] The value of an attribute bound with { } is one expression, closed by \'"\' right after its \'}\': to join text and values, bind a template literal, e.g. title="{ `Hello ${name}` }"',
    page: 'templates/binding'
  },
  {
    phase: 'Parser',
    message: '[Parser] The template nests more than 512 elements, blocks and bindings into one another: move part of it into a component or a template',
    page: 'templates/overview'
  },
  {
    phase: 'Parser',
    message: '[Parser] The expression nests more than 256 operations, calls, accesses or groups into one another: split it with @let, or move it into a member of the component',
    page: 'templates/expressions'
  },
  {
    phase: 'Parser',
    message: '[Parser] Expected an expression.',
    page: 'templates/expressions'
  },
  {
    phase: 'Parser',
    message: "[Parser] 'row(, item)' misses an expression.",
    page: 'templates/expressions'
  },
  {
    phase: 'Parser',
    message: "[Parser] 'a ? b' is not a valid expression: ':' expected.",
    page: 'templates/expressions'
  },
  {
    phase: 'Parser',
    message: '[Parser] An interpolation has one brace on each side: write { count() }, not {{ count() }}.',
    page: 'templates/expressions'
  },
  {
    phase: 'Parser',
    message: "[Parser] '++' and '--' are not allowed inside template expressions: they assign.",
    page: 'templates/expressions'
  },
  {
    phase: 'Parser',
    message: '[Parser] \'this\' is not written in templates, which read the members of the component by their name, e.g. { label } or (click)="save()".',
    page: 'templates/expressions'
  },
  {
    phase: 'Parser',
    message: "[Parser] '??' cannot share an operand with '||' or '&&' without parentheses, e.g. (a ?? b) || c.",
    page: 'templates/expressions'
  },
  {
    phase: 'Parser',
    message: "[Parser] A tagged template literal is written on one line in templates: the code generated from the template, indented line by line, cannot keep the line breaks its tag reads as written. Write them as \\n, or as ${'\\n'} where the tag reads the raw strings (String.raw).",
    page: 'templates/expressions'
  },
  {
    phase: 'Parser',
    message: "[Parser] 'number + 1' is not a type alone: a cast closes a whole interpolation or argument, so nothing follows its type. Cast inside a call (format(value as Date)) or compute the value in the class.",
    page: 'templates/expressions'
  },
  {
    phase: 'Parser',
    message: "[Parser] 'number); alert(1); (0' is not a valid type: ',' expected.",
    page: 'templates/expressions'
  },
  {
    phase: 'Parser',
    message: "[Parser] A block, a @render or an element with a structural directive cannot be written inside <textarea>, whose content the HTML parser reads as text: the comments marking it on the server would be text too. Compute the text with an interpolation instead, e.g. { done() ? 'Done' : 'Pending' }",
    page: 'templates/overview'
  },
  {
    phase: 'Parser',
    message: '[Parser] <b> cannot be written inside <textarea>, whose content the HTML parser reads as text: its tags would be text in the HTML of the server. Write text and interpolations only',
    page: 'templates/overview'
  },
  {
    phase: 'Parser',
    message: '[Parser] <DIV> is read by the parser of the browser as <div>: write <div>',
    page: 'templates/overview'
  },
  {
    phase: 'Parser',
    message: '[Parser] "viewbox" is read by the parser of the browser as viewBox on an SVG element: write viewBox',
    page: 'templates/svg-mathml'
  },
  {
    phase: 'Parser',
    message: '[Parser] "strokeWidth" is no attribute of SVG: write stroke-width',
    page: 'templates/svg-mathml'
  },
  {
    phase: 'Parser',
    message: '[Parser] <UserCard> is no element of HTML: a component is written with the tag its selector gives it, e.g. <user-card>',
    page: 'templates/imports'
  },
  {
    phase: 'Parser',
    message: '[Parser] "Style" is read by the parser of the browser in lower case, and a template names style so: write style',
    page: 'templates/overview'
  },
  {
    phase: 'Parser',
    message: '[Parser] The encoding of an <annotation-xml> decides whether the browser reads its content as HTML or as MathML: write it as a static attribute, e.g. encoding="text/html"',
    page: 'templates/overview'
  },
  {
    phase: 'Parser',
    message: "[Parser] @for has at most three sections, separated by \";\": write its aliases in the third one, separated by \",\", e.g. 'i = $index, c = $count'.",
    page: 'templates/for'
  },
  {
    phase: 'Parser',
    message: "[Parser] 'FirstAssignment' is not allowed inside template expressions.",
    page: 'templates/expressions'
  },
  {
    phase: 'Parser',
    message: "[Parser] 'let i' is not a valid alias identifier.",
    page: 'templates/for'
  },
  {
    phase: 'Parser',
    message: "[Parser] 'package' is reserved in templates: give the item another name.",
    page: 'templates/for'
  },
  {
    phase: 'Parser',
    message: '[Parser] <input> declares more than one element ref (#first, #second): an element has a single name',
    page: 'templates/element-refs'
  },
  {
    phase: 'Parser',
    message: '[Parser] <div> cannot declare #panel: its structural directives may not render it. Declare the ref on an element inside it, whose content is a scope of its own',
    page: 'templates/element-refs'
  },
  {
    phase: 'Parser',
    message: "[Parser] '2fields' is not a valid name for an element ref: it must be an identifier.",
    page: 'templates/element-refs'
  },
  {
    phase: 'Parser',
    message: "[Parser] '2total' is not a valid name for a @let: it must be an identifier.",
    page: 'templates/let'
  },
  {
    phase: 'Parser',
    message: '[Parser] A <template> declares only its name, its parameters and static attributes, e.g. <template column(order: Order) header="Total">: it renders nothing where it is declared, but where a @render calls it',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'Parser',
    message: '[Parser] The parameters of a template are declared like the ones of a function, each one with its type, e.g. <template row(item: Item, index: number)>',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] The parameter \'item\' of template "row" needs a type or a default value, e.g. item: string or item = \'\': only a template given to a component reading it from its content (@Query.contentTemplate) takes the types of its arguments from it',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'Parser',
    message: '[Parser] The parameter \'index: number\' of template "row" must be optional or have a default value, as \'dense = false\' before it: a @render leaves out only the last arguments',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'Parser',
    message: '[Parser] Template "row" declares the parameter "item" more than once',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'Parser',
    message: "[Parser] '2row' cannot name a template: it must be an identifier",
    page: 'templates/reusable-templates'
  },
  {
    phase: 'Parser',
    message: '[Parser] The content of a <template> is static HTML, which the code using the template clones: it cannot interpolate values, render blocks or declare templates. Declare a template with <template name(…)> and render it with @render to bind values',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'Parser',
    message: '[Parser] <b> is in the content of a <template>, static HTML which the code using the template clones: it takes only static attributes',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'Parser',
    message: '[Parser] A <template> cannot declare a shadow root with "shadowrootmode": the server writes the shadow root of each component',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'Parser',
    message: '[Parser] <TEMPLATE> is written in lower case, <template>: the parser of the browser reads it as a <template> whatever its case',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'Generator',
    message: '[Generator] <my-list> cannot receive the template "row" as content: a structural directive is applied to it, whose content is a scope of its own. Apply the directive to an element wrapping it',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] <user-list> reads no content template named "rwo": UserListComponent reads row (@Query.contentTemplate)',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] <user-list> is given the template "row" more than once, while UserListComponent reads one: pass one, or read them all with @Query.contentTemplateAll',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] <ex-option-list> is missing the content template "option" OptionListComponent requires (@Query.contentTemplateRequired): write <template option(…)> among its children',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] The attributes of the template "row" are read only by @Query.contentTemplateAll, while UserListComponent reads the template with @Query.contentTemplate: remove them, or read the templates with @Query.contentTemplateAll',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] The attributes of the template "column" describe it to a component it is given to as content, which reads them with @Query.contentTemplateAll: write the template among the children of the element of a component, or remove them',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] Template "column" is declared more than once in this scope, as the templates given as content to components may be: only the component reads them, with @Query.contentTemplateAll. Give the template a name of its own to read it here',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'Runtime',
    message: 'No template named \'row\' is passed as content to <my-list>, as its required content template query needs',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'Runtime',
    message: '<my-card> is an interactive component a static one renders, which hydrates by itself in the browser: it cannot receive templates as content',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'TypeChecker',
    message: 'Argument of type \'string\' is not assignable to parameter of type \'__Template<unknown[]>\'.',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'Parser',
    message: '[Parser] "[class.on]" is not a binding: brackets declare only a two-way binding, [(name)]="signal": write class.on="{ expression }"',
    page: 'templates/binding'
  },
  {
    phase: 'Parser',
    message: '[Parser] class. names no class: write class. followed by the name of the class, e.g. class.active="{ expression }"',
    page: 'templates/binding'
  },
  {
    phase: 'Parser',
    message: '[Parser] style.color sets the style property by the value of an expression: style.color="{expression}"',
    page: 'templates/binding'
  },
  {
    phase: 'Parser',
    message: '[Parser] style.width.PX does not name a style property: write it in kebab-case or in camelCase, followed by its unit if any, e.g. style.width.px, or a custom property, e.g. style.--accent',
    page: 'templates/binding'
  },
  {
    phase: 'Parser',
    message: '[Parser] style.width.foo sets width in "foo", which is not a unit of CSS: write one of them, e.g. px, rem, %, vh',
    page: 'templates/binding'
  },
  {
    phase: 'Parser',
    message: '[Parser] Style property "width" is bound more than once on <div>',
    page: 'templates/for'
  },
  {
    phase: 'Parser',
    message: '[Parser] style.color cannot be bound inside a directive: bind it on the element',
    page: 'templates/binding'
  },
  {
    phase: 'Parser',
    message: '[Parser] @empty must follow the block of a @for',
    page: 'templates/for'
  },
  {
    phase: 'Parser',
    message: '[Parser] @empty takes no parameters: it is rendered while the @for has no items',
    page: 'templates/for'
  },
  {
    phase: 'TypeChecker',
    message: 'Argument of type \'string\' is not assignable to parameter of type \'never\'.',
    page: 'templates/for'
  },
  {
    phase: 'Runtime',
    message: '@for iterates an array, a number or an iterable (a Map, a Set…), not a string',
    page: 'templates/for'
  },
  {
    phase: 'Parser',
    message: '[Parser] @render passes each argument to its parameter: spread the values in separate arguments, e.g. @render row(pair()[0], pair()[1])',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'Parser',
    message: '[Parser] @hydrate needs a trigger: use load, idle, timer, visible, interaction, hover, never, or when followed by an expression, each one after prefetch to load the modules only',
    page: 'tools/ssr/progressive-hydration'
  },
  {
    phase: 'Parser',
    message: '[Parser] Unknown @hydrate trigger "viewport": use load, idle, timer, visible, interaction, hover, never, or when followed by an expression, each one after prefetch to load the modules only',
    page: 'tools/ssr/progressive-hydration'
  },
  {
    phase: 'Parser',
    message: '[Parser] The trigger "idle" is declared twice',
    page: 'tools/ssr/progressive-hydration'
  },
  {
    phase: 'Parser',
    message: '[Parser] The trigger "never" stands alone: any other trigger would hydrate the content',
    page: 'tools/ssr/progressive-hydration'
  },
  {
    phase: 'Parser',
    message: '[Parser] The trigger "never" loads nothing: it cannot follow prefetch',
    page: 'tools/ssr/progressive-hydration'
  },
  {
    phase: 'Parser',
    message: '[Parser] A trigger of @hydrate watches the elements of its content: it takes no element ref',
    page: 'tools/ssr/progressive-hydration'
  },
  {
    phase: 'Parser',
    message: '[Parser] @placeholder must follow the block of a @client or a @defer',
    page: 'tools/ssr/client-only'
  },
  {
    phase: 'Parser',
    message: '[Parser] The @placeholder of a @client takes no parameters: the server renders it, and the browser replaces it at once',
    page: 'tools/ssr/client-only'
  },
  {
    phase: 'Parser',
    message: '[Parser] @defer needs a trigger: use load, idle, timer, visible, interaction, hover, or when followed by an expression, each one after prefetch to load the modules only',
    page: 'templates/defer'
  },
  {
    phase: 'Parser',
    message: '[Parser] Unknown @defer trigger "never": use load, idle, timer, visible, interaction, hover, or when followed by an expression, each one after prefetch to load the modules only',
    page: 'templates/defer'
  },
  {
    phase: 'Parser',
    message: '[Parser] @defer needs a trigger after prefetch: use load, idle, timer, visible, interaction, hover, or when followed by an expression, each one after prefetch to load the modules only',
    page: 'templates/defer'
  },
  {
    phase: 'Parser',
    message: '[Parser] The trigger "timer" needs a duration, such as timer(500ms)',
    page: 'templates/defer'
  },
  {
    phase: 'Parser',
    message: '[Parser] Expected a duration, such as 500ms or 1s, got "soon"',
    page: 'templates/defer'
  },
  {
    phase: 'Parser',
    message: '[Parser] The trigger "load" takes no arguments',
    page: 'templates/defer'
  },
  {
    phase: 'Parser',
    message: '[Parser] The trigger "hover" takes at most one argument',
    page: 'templates/defer'
  },
  {
    phase: 'Parser',
    message: '[Parser] Expected the element ref naming the element to watch, got "a.b"',
    page: 'templates/defer'
  },
  {
    phase: 'Parser',
    message: '[Parser] Expected the options of the observer as an object literal, such as { rootMargin: \'200px\' }, got "margin"',
    page: 'templates/defer'
  },
  {
    phase: 'Parser',
    message: '[Parser] Unknown parameter "after 1s" of @placeholder: use minimum followed by a duration, such as minimum 500ms',
    page: 'templates/defer'
  },
  {
    phase: 'Parser',
    message: '[Parser] The parameter "minimum" of @loading is declared twice',
    page: 'templates/defer'
  },
  {
    phase: 'Parser',
    message: '[Parser] @loading is declared twice for this @defer',
    page: 'templates/defer'
  },
  {
    phase: 'Parser',
    message: '[Parser] @loading must follow the block of a @defer or of an @await',
    page: 'templates/defer'
  },
  {
    phase: 'Parser',
    message: '[Parser] @loading is declared twice for this @await',
    page: 'templates/await'
  },
  {
    phase: 'Parser',
    message: '[Parser] The @loading of an @await takes no parameters: it is rendered while one of its resources loads',
    page: 'templates/await'
  },
  {
    phase: 'Parser',
    message: '[Parser] @try needs a @catch: write @catch (error) { … } right after its block',
    page: 'templates/try'
  },
  {
    phase: 'Parser',
    message: '[Parser] @catch must follow the block of a @try',
    page: 'templates/try'
  },
  {
    phase: 'Parser',
    message: '[Parser] (click) never runs: the server renders a @placeholder, and the browser replaces it without running its code',
    page: 'tools/ssr/client-only'
  },
  {
    phase: 'Build',
    message: '\'document\' exists only in the browser: on the server it is undefined. Read it in a @client block, or check it with typeof.',
    page: 'tools/ssr/client-only'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] foreign-thing selector is not associated to any WebComponent imported in the template, nor declared in customElements',
    page: 'templates/imports'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] sl-button is both imported as a WebComponent and declared in customElements',
    page: 'components/registration'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] @@exTint selector is not associated to any Directive imported in the template',
    page: 'directives/overview'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] x-card is missing the following required properties: ● name',
    page: 'components/inputs'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] Required property "name" of <x-card> must always be bound: bind it in every branch of its conditional binding, which an @else, a @default or @default never; closes, or outside of it.',
    page: 'templates/conditional-bindings'
  },
  {
    phase: 'TypeChecker',
    message: '\'valuechange\' is not an event of <ex-quantity-picker>: the listener hears it only when it is dispatched on the element, or bubbles up to it from its content (composed, to leave a shadow root). Set "strictEvents": false in xaendar.json to turn this warning off.',
    page: 'components/outputs'
  },
  {
    phase: 'TypeChecker',
    message: '\'count\' is a signal or a function, not the value to write: call it to read its value, count().',
    page: 'templates/text-interpolation'
  },
  {
    phase: 'TypeChecker',
    message: '\'open\' is a signal or a function, always true: call it to read its value, open().',
    page: 'templates/binding'
  },
  {
    phase: 'TypeChecker',
    message: '\'count\' is a signal or a function, not the value expected here: call it to read its value, count().',
    page: 'components/inputs'
  },
  {
    phase: 'TypeChecker',
    message: '\'items\' is a signal, whose length is the one of a function: call it to read its value, items().length.',
    page: 'signals/overview'
  },
  {
    phase: 'TypeChecker',
    message: '\'user()\' is a value, not the signal or the function expected here: give it without calling it, user.',
    page: 'templates/await'
  },
  {
    phase: 'TypeChecker',
    message: 'An object is written as [object Object]: toggle each class with class.name="{ … }", or give it to @@class.',
    page: 'components/styling'
  },
  {
    phase: 'TypeChecker',
    message: 'This listener does nothing: open() only reads the signal. Write it, as in open.set(…), or call a method of the component.',
    page: 'templates/events'
  },
  {
    phase: 'TypeChecker',
    message: '{ id() } is written as text: an attribute holds either a text or one expression. Write href="{ `/users/${id()}` }", or, to keep the braces, href="{ \'/users/{ id() }\' }".',
    page: 'templates/binding'
  },
  {
    phase: 'TypeChecker',
    message: 'The rows are tracked by their index: when the items are sorted, or one is added or removed before others, <input> keeps what the user wrote for another item. Track a key of the item, as in track item.id, or write track ($index) when the items never change place.',
    page: 'templates/for'
  },
  {
    phase: 'TypeChecker',
    message: '<usercard> is no element of HTML, SVG or MathML: the browser renders its content alone, with no style nor behavior. Write the selector of a component, which holds a hyphen, or an element that exists. If browsers have it, list it in customElements of xaendar.json.',
    page: 'components/registration'
  },
  {
    phase: 'TypeChecker',
    message: '"user-name" is not an input of UserCard. Did you mean "userName"? To write the attribute, use attr.user-name.',
    page: 'templates/binding'
  },
  {
    phase: 'TypeChecker',
    message: '"placehodler" is no attribute of <input>. Did you mean "placeholder"? To keep the name, use attr.placehodler.',
    page: 'templates/binding'
  },
  {
    phase: 'TypeChecker',
    message: '"className" is no attribute of HTML: write class.',
    page: 'templates/binding'
  },
  {
    phase: 'TypeChecker',
    message: '"onClick" is no listener: write (click)="…".',
    page: 'templates/events'
  },
  {
    phase: 'TypeChecker',
    message: '"v-if" is a directive of Vue, which does nothing here: write a block, @if (condition) { … }.',
    page: 'templates/overview'
  },
  {
    phase: 'TypeChecker',
    message: '\'click.stop\' is not an event of <button>: a listener has no .stop. Write (click), and call $event.stopPropagation() in the method.',
    page: 'templates/events'
  },
  {
    phase: 'TypeChecker',
    message: '<img> has no alt: a screen reader may read the name of its file. Describe the picture, alt="…", or write alt="" when it is decorative.',
    page: 'templates/accessibility'
  },
  {
    phase: 'TypeChecker',
    message: '(click) on <li> is out of reach of the keyboard: put a <button> inside it.',
    page: 'templates/accessibility'
  },
  {
    phase: 'TypeChecker',
    message: '<a> without href is no link, and the keyboard does not reach it: write where it leads, href="…", or a <button> for an action.',
    page: 'templates/accessibility'
  },
  {
    phase: 'TypeChecker',
    message: '<button> has no text a screen reader can read: write one in it, or aria-label="…".',
    page: 'templates/accessibility'
  },
  {
    phase: 'TypeChecker',
    message: 'tabindex="3" comes before everything else of the page, out of its order: write tabindex="0", or tabindex="{ 3 }" when it is meant.',
    page: 'templates/accessibility'
  },
  {
    phase: 'TypeChecker',
    message: '"yes" is no value of aria-expanded: write true or false.',
    page: 'templates/accessibility'
  },
  {
    phase: 'TypeChecker',
    message: 'role="checkbox" needs aria-checked, which a screen reader reads with it: write it, or use <input type="checkbox">.',
    page: 'templates/accessibility'
  },
  {
    phase: 'Parser',
    message: '[Parser] <style> cannot be written in a template: the styles of a component go in its stylesheet (styleUrl)',
    page: 'templates/binding'
  },
  {
    phase: 'Parser',
    message: '[Parser] <plaintext> cannot be written in a template: the parser of the browser never closes it, reading as its text whatever follows it, the rest of the page included. Show a preformatted text with <pre>',
    page: 'templates/binding'
  },
  {
    phase: 'Parser',
    message: '[Parser] <math> cannot be written inside SVG content: the parser of the browser reads it as an SVG element, not as MathML. Write it inside a <foreignObject>',
    page: 'templates/binding'
  },
  {
    phase: 'Parser',
    message: '[Parser] <svg> cannot be written inside MathML content: the parser of the browser reads it as a MathML element, not as SVG. Write it inside an <annotation-xml>',
    page: 'templates/binding'
  },
  {
    phase: 'Parser',
    message: '[Parser] <xmp> cannot be written inside <select>: the parser of the browser reads its content as markup there, not as text, so a value interpolated in it would be elements of the page. Write it out of the <select>',
    page: 'templates/binding'
  },
  {
    phase: 'Parser',
    message: '[Parser] <div> cannot be written inside SVG content: it is an HTML element, which the browser does not render there. Write it inside a <foreignObject>',
    page: 'templates/svg-mathml'
  },
  {
    phase: 'Parser',
    message: '[Parser] <b> cannot be written inside the <title> of an <svg>: the browser shows its text alone. Write text, interpolations and blocks only',
    page: 'templates/svg-mathml'
  },
  {
    phase: 'Parser',
    message: '[Parser] <x-chart> cannot be written inside SVG content: the parser of the browser creates no custom element there, and reads what the server writes for it as markup. Write it inside an element whose content is HTML, as a <foreignObject>',
    page: 'templates/binding'
  },
  {
    phase: 'Parser',
    message: '[Parser] @render cannot be written inside <mglyph>: the parser of the browser reads what it writes there as MathML, not as HTML. Write it out of the <mglyph>',
    page: 'templates/binding'
  },
  {
    phase: 'Parser',
    message: '[Parser] <xmp> cannot hold an interpolation inside a <template>: a @render may write it where the parser of the browser reads its content as markup, as below a <select>, so its value would be elements of the page. Write the element where it is shown',
    page: 'templates/binding'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] Binding onclick writes code the browser runs from a value of the application: listen to the click event instead, or set "security": { "rejectUnsafeBindings": false } in xaendar.json to allow it.',
    page: 'templates/binding'
  },
  {
    phase: 'Runtime',
    message: 'Xaendar: the URL bound to href runs code (javascript:alert(1)): href is left out, as "security": { "urls": "remove" } in xaendar.json asks.',
    page: 'templates/binding'
  },
  {
    phase: 'Runtime',
    message: 'Xaendar: the URL bound to src loads a resource from an origin the application does not trust (https://videos.example.net/embed/42): src is left out, as "security": { "resourceUrls": "remove" } in xaendar.json asks.',
    page: 'templates/binding'
  },
  {
    phase: 'Runtime',
    message: 'Xaendar: the URL bound to href runs code (javascript:alert(1)): it is written as it is. Bind a URL of the application, or mark it with trustUrl() when the application trusts it, or set "security": { "urls": "remove" } in xaendar.json to leave it out.',
    page: 'templates/binding'
  },
  {
    phase: 'Runtime',
    message: 'Xaendar: the URL bound to src loads a resource from an origin the application does not trust (https://videos.example.net/embed/42): it is written as it is. Bind a URL of the application, add its origin to "trustedOrigins", or mark it with trustResourceUrl() when the application trusts it, or set "security": { "resourceUrls": "remove" } in xaendar.json to leave it out.',
    page: 'templates/binding'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] Binding sandbox sets a restriction of the <iframe> from a value of the application, which the browser applies only to the page it loads next: write it as a static attribute, or set "security": { "rejectUnsafeBindings": false } in xaendar.json to allow it.',
    page: 'templates/binding'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] sandbox in a conditional binding of an <iframe> restricts only the page it loads next, not the one already loading: write it outside of the binding, or choose between two <iframe> with an @if block, or set "security": { "rejectUnsafeBindings": false } in xaendar.json to allow it.',
    page: 'templates/binding'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] attributeName="href" in a conditional binding of a <set> applying directives makes the browser follow a URL one of them may have written in another attribute, which no check reaches: write it outside of the binding, or choose between two <set> with an @if block, or set "security": { "rejectUnsafeBindings": false } in xaendar.json to allow it.',
    page: 'templates/binding'
  },
  {
    phase: 'Runtime',
    message: '@HostAttribute(\'sandbox\') on <iframe> sets a restriction of the <iframe> from a value of the application, which the browser applies only to the page it loads next: write it as a static attribute, or set "security": { "rejectUnsafeBindings": false } in xaendar.json to allow it.',
    page: 'templates/binding'
  },
  {
    phase: 'Build',
    message: '"trustedOrigins" of the security of xaendar.json lists cdn.example.com, which is not an origin: write its scheme, its host and its port, if any, as https://cdn.example.com',
    page: 'templates/binding'
  },
  {
    phase: 'Runtime',
    message: 'The allowAttributes of the sanitizer list onclick, keeping an attribute the browser runs (on*, srcdoc): render a trusted HTML with trustHtml(), or with a sanitizer of the application, instead',
    page: 'directives/inner-html'
  },
  {
    phase: 'Runtime',
    message: 'Xaendar: @@innerHtml on the <p> of <app-comment> wrote its HTML without the tags <p>, <ul>, <li>, which that element cannot hold: apply it to a <div> for blocks, a <ul> for an <li> without its list, a <tbody> for a <tr> without its table',
    page: 'directives/inner-html'
  },
  {
    phase: 'Runtime',
    message: '@@innerHtml is applied to an <article> the template gives content: the HTML replaces it, write the element empty, e.g. <article @@innerHtml(html="{ html }") />',
    page: 'directives/inner-html'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] Unknown property "shade" on @@exTint (TintDirective has no @Property with this name).',
    page: 'directives/custom'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] "showValue" is the property of an input of XCard declaring the alias "show-value": bind it as show-value="…".',
    page: 'components/inputs'
  },
  {
    phase: 'Parser',
    message: '[Parser] [(value)] binds a writable signal, named without braces nor call: [(value)]="signal"',
    page: 'components/two-way-binding'
  },
  {
    phase: 'Parser',
    message: '[Parser] [(value)] binds a writable signal, named without braces nor call: a member, a variable of the template or one of their properties, e.g. [(value)]="count"',
    page: 'components/two-way-binding'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] [(value)] binds a model of a component or of a directive: <input> is not a component imported in the template.',
    page: 'components/two-way-binding'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] [(value)] binds the input "value" and its event "valueChange", which QuantityLabelComponent does not both declare: declare a model with @Model, or an input and an event with these names.',
    page: 'components/two-way-binding'
  },
  {
    phase: 'TypeChecker',
    message: "Type 'HTMLDivElement' does not satisfy the expected type 'HTMLInputElement'.",
    page: 'directives/custom'
  },
  {
    phase: 'TypeChecker',
    message: "Type 'string' does not satisfy the expected type 'number'.",
    page: 'components/inputs'
  },
  {
    phase: 'TypeChecker',
    message: "Property 'secret' is private and only accessible within class 'XCard'.",
    page: 'templates/expressions'
  },
  {
    phase: 'TypeChecker',
    message: "Property 'LIMIT' does not exist on type 'XCard'.",
    page: 'templates/expressions'
  },
  {
    phase: 'TypeChecker',
    message: "This comparison appears to be unintentional because the types '1' and '2' have no overlap.",
    page: 'templates/expressions'
  },
  {
    phase: 'TypeChecker',
    message: "'task' is a template variable, not a signal: remove the parentheses and read it as task, since the variables of a template (@for, @let, parameters of a template) hold their values",
    page: 'templates/for'
  },
  {
    phase: 'TypeChecker',
    message: '@switch is not exhaustive: no @case covers "delivered". Add the missing @case, or replace @default never; with a @default branch.',
    page: 'templates/switch'
  },
  {
    phase: 'Parser',
    message: '[Parser] @default never; cannot be declared with a @default branch: it states that the @case branches cover every value of the @switch',
    page: 'templates/switch'
  },
  {
    phase: 'Parser',
    message: '[Parser] @default never; must be the last item of a @switch',
    page: 'templates/switch'
  },
  {
    phase: 'Parser',
    message: '[Parser] <legacy:div> names a scope, which holds only components: div is not a custom element name',
    page: 'components/scoped-elements'
  },
  {
    phase: 'Lexer',
    message: '[Lexer] @default never declares no branch: end it with a semicolon, as in @default never;',
    page: 'templates/switch'
  },
  {
    phase: 'TypeChecker',
    message: "'prices.coffee' is possibly 'undefined'.",
    page: 'templates/expressions'
  },
  {
    phase: 'Build',
    message: 'Invalid custom element name "laberr" in component XCard - <path>',
    page: 'components/registration'
  },
  {
    phase: 'Build',
    message: 'Selector "x-card" of component "A" - <path> is already used by component "B" - <path>. Custom element names must be unique.',
    page: 'components/registration'
  },
  {
    phase: 'Build',
    message: 'Selector "exTint" of directive "A" - <path> is already used by directive "B" - <path>. Directive selectors must be unique.',
    page: 'directives/overview'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] The trigger "visible" watches the elements the server renders, and this @hydrate renders none: add an element, or a @placeholder holding one to its @client',
    page: 'tools/ssr/progressive-hydration'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] The trigger "visible" watches the elements of the @placeholder, and this @defer renders none before its trigger: add a @placeholder holding an element, or name the element to watch with an element ref, such as hover(button)',
    page: 'templates/defer'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] <tr> cannot be written right inside <table>: the browser moves it. Write it inside a <tbody>',
    page: 'tools/ssr/hydration'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] <div> cannot be written inside <p>: the browser closes the <p> before it. Write a <div> in place of the <p>',
    page: 'tools/ssr/hydration'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] @client is only for a project rendering on the server: declare "ssr" in its xaendar.json, or remove the block',
    page: 'tools/ssr/client-only'
  },
  {
    phase: 'Build',
    message: 'The ssr option of XCard is only for a project rendering on the server: declare "ssr" in its xaendar.json, or remove the option - <path>',
    page: 'tools/ssr/client-only'
  },
  {
    phase: 'Build',
    message: 'Could not find template at <path>',
    page: 'components/registration'
  },
  {
    phase: 'Build',
    message: 'Could not find style at <path>',
    page: 'components/styling'
  },
  {
    phase: 'Build',
    message: 'The templateUrl option of XCard must be a string literal - <path>',
    page: 'components/anatomy'
  },
  {
    phase: 'Build',
    message: 'The options of @WebComponent in XCard must be an object literal - <path>',
    page: 'components/anatomy'
  },
  {
    phase: 'Build',
    message: 'The options of @WebComponent in XCard must be written one by one: the compiler reads them from the source, never through a spread or a computed name - <path>',
    page: 'components/anatomy'
  },
  {
    phase: 'Build',
    message: 'The alias option of @Property of XCard.size must be a string literal - <path>',
    page: 'components/inputs'
  },
  {
    phase: 'Build',
    message: 'XCard has two inputs a template binds as size, label and size: give one of them another alias - <path>',
    page: 'components/inputs'
  },
  {
    phase: 'Build',
    message: 'The compiler cannot read Openable(CustomElement), a base class of XCard: the inputs and the events it declares are unknown to the templates, and so are its members named like a global (close, open). Declare them in XCard, in another base class or in a host directive - <path>',
    page: 'components/inheritance'
  },
  {
    phase: 'Build',
    message: 'The hostDirectives option of XCard must be an array literal: the compiler reads it from the source - <path>',
    page: 'directives/custom'
  },
  {
    phase: 'Build',
    message: 'The ssr option of XCard must be an object literal, its options written one by one - <path>',
    page: 'tools/ssr/static-components'
  },
  {
    phase: 'Build',
    message: 'The ssr.render option of XCard must be the literal false - <path>',
    page: 'tools/ssr/client-only'
  },
  {
    phase: 'Build',
    message: 'The ssr.hydrate option of XCard must be a string literal next to ssr.render - <path>',
    page: 'tools/ssr/progressive-hydration'
  },
  {
    phase: 'Build',
    message: 'XCard must be declared in a file ending with .xd.component.ts - <path>',
    page: 'components/anatomy'
  },
  {
    phase: 'Build',
    message: 'XCard must be declared with a name at the top level of a file ending with .xd.component.ts: the compiler gives no template to a class declared inside a function, a block or an expression - <path>',
    page: 'components/anatomy'
  },
  {
    phase: 'Build',
    message: 'Unsupported stylesheet extension ".styl" for <path>.',
    page: 'components/styling'
  },
  {
    phase: 'Build',
    message: 'Preprocessor dependency "sass-embedded" not found. Did you install it? Try `npm install -D sass-embedded`.',
    page: 'components/styling'
  },
  {
    phase: 'Build',
    message: 'Failed to compile style - <path>',
    page: 'components/styling'
  },
  {
    phase: 'Build',
    message: 'Could not find the static block applying the decorators of class "MyAppRootComponent" in the transpiled output. Make sure @rolldown/plugin-babel with @babel/plugin-proposal-decorators runs before xaendarPlugin() in your Vite config.',
    page: 'tools/build'
  },
  {
    phase: 'Build',
    message: 'Failed to compile component - <path>',
    page: 'tools/build'
  },
  {
    phase: 'Build',
    message: 'Error: Unable to resolve module path "./nope" for "Nope".',
    page: 'templates/imports'
  },
  {
    phase: 'Build',
    message: '<path> does not export render(url): export the function rendering a page on the server',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'Build',
    message: 'first and second are both the scope "legacy": a template names each scope once, before its tags and its selectors',
    page: 'components/scoped-elements'
  },
  {
    phase: 'Build',
    message: 'Selector "acme-button" is defined by both @acme/ui-v2 and @acme/ui-v1: @acme/ui-v2 defines it globally, use the one of @acme/ui-v1 through a scope (createScope)',
    page: 'components/scoped-elements'
  },
  {
    phase: 'Build',
    message: '@acme/ui 1.0.0 was compiled by Xaendar 1.5.2, whose compiled templates this version does not run: install a version of @acme/ui built with this version of Xaendar, or build it again with xd build.',
    page: 'tools/cli'
  },
  {
    phase: 'Build',
    message: 'The packages of Xaendar must all have the same version: the compiler is 1.6.0, the project has @xaendar/router 1.6.1. Update them together with `npx @xaendar/cli@latest update`',
    page: 'tools/cli'
  },
  {
    phase: 'Build',
    message: '@xaendar/core/signals, which <path> imports, does not exist: import signal, computed, effect and the other functions and types of the signals from @xaendar/reactivity (xd add reactivity), and the types of the inputs, models and queries (InputSignal, ModelSignal, QuerySignal) from @xaendar/core',
    page: 'signals/overview'
  },
  {
    phase: 'TypeChecker',
    message: 'Module \'"<path>"\' has no exported member \'Callout\'.',
    page: 'templates/imports'
  },
  {
    phase: 'TypeChecker',
    message: '\'title\' is also a member of XCard: import it under another name (… as name), or rename the member.',
    page: 'templates/imports'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] "root" is reserved in templates: import it under another name (… as name).',
    page: 'templates/imports'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] "field" is read before the element it names is created: only an event handler or the content of a @defer can read an element ref declared after it',
    page: 'templates/element-refs'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] The track expression of a @for cannot read the element ref "field": track the item, a property of it, or $index',
    page: 'templates/element-refs'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] Template "row" is declared among HTML elements, and its content cannot be rendered among SVG elements: declare it in the namespace it is rendered in',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] "field" is read by the template rendered by @render row before the element it names is created: render the template after the element, or read the ref from an event handler',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] "total" is read before its @let: only an event handler or the content of a @defer can read a @let declared after it',
    page: 'templates/let'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] "total" is read by the template rendered by @render row before its @let: render the template after the @let, or read it from an event handler',
    page: 'templates/let'
  },
  {
    phase: 'TypeChecker',
    message: '[TypeChecker] The track expression of a @for cannot read the @let "total": track the item, a property of it, or $index',
    page: 'templates/let'
  },
  {
    phase: 'TypeChecker',
    message: "'total' is a template variable, not a signal: remove the parentheses and read it as total, since the variables of a template (@for, @let, parameters of a template) hold their values",
    page: 'templates/let'
  },
  {
    phase: 'TypeChecker',
    message: 'Expected 2 arguments, but got 1.',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'Runtime',
    message: 'XCard does not seem to have a Render Function',
    page: 'components/registration'
  },
  {
    phase: 'Runtime',
    message: 'ReferenceError: Signal is not defined',
    page: 'installation'
  },
  {
    phase: 'Runtime',
    message: 'Error: No directive registered for selector "exTint"',
    page: 'directives/overview'
  },
  {
    phase: 'Runtime',
    message: 'Error: Directive TintDirective registered for selector "exTint" is not a StructuralDirective',
    page: 'directives/overview'
  },
  {
    phase: 'Runtime',
    message: 'Error: Selector "exTint" is already used by directive TintDirective',
    page: 'directives/overview'
  },
  {
    phase: 'Runtime',
    message: "Error: No element matches the required query 'input' of <x-search>",
    page: 'components/queries'
  },
  {
    phase: 'Runtime',
    message: "Error: No element matches the required content query '[header]' of <x-card>",
    page: 'components/content-queries'
  },
  {
    phase: 'Runtime',
    message: 'Error: The required input "name" of ProfileComponent is not bound by a group without condition of createComponent',
    page: 'components/dynamic-creation'
  },
  {
    phase: 'Runtime',
    message: 'Error: The required input "name" of ProfileComponent is not bound by the inputs of renderToString',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'Runtime',
    message: 'Error: "userId" is the property of an input of ProfileComponent declaring an alias: bind it by its alias',
    page: 'components/dynamic-creation'
  },
  {
    phase: 'Runtime',
    message: 'Error: CardComponent does not declare a property named "hedaing"',
    page: 'components/dynamic-creation'
  },
  {
    phase: 'Runtime',
    message: "Error: @HostAttribute('class.') names no class",
    page: 'components/host-bindings'
  },
  {
    phase: 'Runtime',
    message: "Error: @HostAttribute('part.') names no part",
    page: 'components/host-bindings'
  },
  {
    phase: 'Runtime',
    message: "Error: @HostAttribute('part.a:b') names a part holding whitespace, a comma or a colon, which exportparts could not forward: write one name, e.g. 'part.selected'",
    page: 'components/host-bindings'
  },
  {
    phase: 'Runtime',
    message: 'Error: @HostAttribute(\'style.width.foo\') sets width in "foo", which is not a unit of CSS: write one of them, e.g. px, rem, %, vh',
    page: 'components/host-bindings'
  },
  {
    phase: 'Runtime',
    message: 'Error: @HostAttribute(\'class.on\') on second binds the class on, which another member binds already',
    page: 'components/host-bindings'
  },
  {
    phase: 'Runtime',
    message: "Error: @HostListener('') names no event",
    page: 'components/host-bindings'
  },
  {
    phase: 'Runtime',
    message: 'Error: @HostListener(\'keydown.ctrl.s\'): "ctrl" is not a modifier of the key event "keydown.ctrl.s": alt, control, meta, shift or code',
    page: 'components/host-bindings'
  },
  {
    phase: 'Runtime',
    message: "Error: @HostAttribute('role') cannot decorate the static member defaultRole",
    page: 'components/host-bindings'
  },
  {
    phase: 'Runtime',
    message: "Error: @HostListener('click') cannot decorate the static method handle",
    page: 'components/host-bindings'
  },
  {
    phase: 'Runtime',
    message: "NotSupportedError: Failed to execute 'define' on 'CustomElementRegistry': the name \"x-card\" has already been used with this registry",
    page: 'components/registration'
  },
  {
    phase: 'Runtime',
    message: "NotSupportedError: Failed to execute 'attachShadow' on 'Element': Shadow root cannot be created on a host which already hosts a shadow tree.",
    page: 'components/anatomy'
  },
  {
    phase: 'Runtime',
    message: '@import rules are not allowed here.',
    page: 'components/styling'
  },
  {
    phase: 'Runtime',
    message: 'ReferenceError: Element ref "field" is read before the element it names is rendered',
    page: 'templates/element-refs'
  },
  {
    phase: 'Runtime',
    message: 'ReferenceError: @let "total" is read before its declaration is rendered',
    page: 'templates/let'
  },
  {
    phase: 'Runtime',
    message: 'Error: An @if or a @switch rendered 16 times in a row: the content of each branch changes the conditions selecting another one',
    page: 'templates/if'
  },
  {
    phase: 'Runtime',
    message: 'Error: A @for rendered 16 times in a row: its rows keep changing its items',
    page: 'templates/for'
  },
  {
    phase: 'Runtime',
    message: 'Error: A @render rendered 16 times in a row: its content keeps changing its template or its arguments',
    page: 'templates/reusable-templates'
  },
  {
    phase: 'Runtime',
    message: 'Error: A @let changed 16 times in a row: what reads it keeps changing its value',
    page: 'templates/let'
  },
  {
    phase: 'Runtime',
    message: 'Error: An @await rendered 16 times in a row: the content of each branch changes the resources selecting another one',
    page: 'templates/await'
  },
  {
    phase: 'Runtime',
    message: 'Error: A conditional binding applied 16 branches in a row: each branch changes the conditions selecting another one',
    page: 'templates/conditional-bindings'
  },
  {
    phase: 'Runtime',
    message: 'ReferenceError: HTMLElement is not defined',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'Runtime',
    message: 'ReferenceError: document is not defined',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'Runtime',
    message: 'closest() needs the tree of the page, which the server does not build (called on <section>): call it in an effect or in a listener, which run in the browser only. What the element shows before the scripts is written with its attributes, classList, style, dataset and textContent.',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'Runtime',
    message: 'This process already renders another application built with @xaendar/ssr, whose elements, services and routes would mix with the ones of this one: run each application in a process, or in a worker thread, of its own',
    page: 'tools/ssr/deployment'
  },
  {
    phase: 'Runtime',
    message: 'The nonce of the page must be a string, not [object Request]: create it in render(url, request), whose second argument is the request of the page, and return the page with its Content-Security-Policy',
    page: 'tools/ssr/hydration'
  },
  {
    phase: 'Runtime',
    message: 'ProductPageComponent is not defined: decorate it with @WebComponent, and install the server DOM with loadServerDom() before importing its module',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'Runtime',
    message: 'ProductPageComponent has no template compiled for the server: build its module with the Vite plugin of @xaendar/build-tools in the server environment',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'Runtime',
    message: 'dist/server/entry-server.js does not export render(url): export the function rendering a page on the server from src/entry-server.ts',
    page: 'tools/ssr/deployment'
  },
  {
    phase: 'Runtime',
    message: '<path>/index.html holds no <!--xd-ssr-->: write it where the page renders its root component, and keep the comments of the page if it is minified',
    page: 'tools/ssr/deployment'
  },
  {
    phase: 'Runtime',
    message: 'htmlAttributes of the page: "x onload" is not a valid attribute name',
    page: 'patterns/theming'
  },
  {
    phase: 'Runtime',
    message: 'The template of the page holds no <!--xd-ssr-->: write it where the page renders its root component, and keep the comments of the page if it is minified',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'Runtime',
    message: 'inputs.product.onSave is a function, which cannot be written into the HTML: pass the data it is built from, and build it in the component',
    page: 'tools/ssr/transfer-state'
  },
  {
    phase: 'Runtime',
    message: 'inputs.price is an instance of Money, which cannot be written into the HTML: pass a plain object, an array, a Date, a Map or a Set',
    page: 'tools/ssr/transfer-state'
  },
  {
    phase: 'Runtime',
    message: 'inputs.category contains itself, which cannot be written into the HTML',
    page: 'tools/ssr/transfer-state'
  },
  {
    phase: 'Runtime',
    message: 'inputs.body holds Symbol(safe html), a symbol key, which cannot be written into the HTML: a trustHtml() or trustUrl() value is built in the component, from the data it is made of',
    page: 'tools/ssr/transfer-state'
  },
  {
    phase: 'Runtime',
    message: 'The key xaendar.resource of the transfer state holds the values of the resources: give the value another key',
    page: 'tools/ssr/transfer-state'
  },
  {
    phase: 'Runtime',
    message: 'Xaendar: the value of the resource user:1 is not transferred, the browser loads it again: the resource user:1 is an instance of User, which cannot be written into the HTML: pass a plain object, an array, a Date, a Map or a Set',
    page: 'patterns/async-data'
  },
  {
    phase: 'Runtime',
    message: 'Xaendar: a resource declaring `stream` has no `key`: the page waits for it, since the browser could not start from its value',
    page: 'tools/ssr/streaming'
  },
  {
    phase: 'Runtime',
    message: 'until(): this resource never loads: it was disposed, or its owner is null on a server, where only the resources of the components load',
    page: 'signals/utilities'
  },
  {
    phase: 'Runtime',
    message: 'Xaendar: a resource failed, and nothing reads its error() nor its status():',
    page: 'patterns/async-data'
  },
  {
    phase: 'Runtime',
    message: 'Xaendar: two resources of the page give the key user:1 with other values: it is not transferred, the browser loads again every resource giving it. Give each data a key of its own',
    page: 'patterns/async-data'
  },
  {
    phase: 'Runtime',
    message: '<acme-button> is already defined by AcmeButton: AcmeButton is not defined globally, use it through a scope (createScope)',
    page: 'components/scoped-elements'
  },
  {
    phase: 'Runtime',
    message: 'Error: The target "#overlays" of @@portal matches no element of the document',
    page: 'directives/portal'
  },
  {
    phase: 'Runtime',
    message: 'Error: The target <body> of @@portal is in another document, as the one of an <iframe>: a portal moves its content only inside its own',
    page: 'directives/portal'
  },
  {
    phase: 'Runtime',
    message: 'Error: <li> applies @@portal at the top of a row of a @for, which moves the nodes of its rows when the items change: apply it to an element inside the row',
    page: 'directives/portal'
  },
  {
    phase: 'Runtime',
    message: '<acme-button> is AcmeButton globally, while the template imports LegacyButton: write it with the name of a scope holding LegacyButton (createScope), e.g. <legacy:acme-button>, or import the class defined globally',
    page: 'components/scoped-elements'
  },
  {
    phase: 'Runtime',
    message: "Error: createScope('legacy') needs the scoped custom element registries, which this browser lacks: load the polyfill @webcomponents/scoped-custom-element-registry before the application",
    page: 'components/scoped-elements'
  },
  {
    phase: 'Runtime',
    message: "Error: AcmeButton is not an element of scope \"legacy\": add it to the elements of createScope('legacy', …)",
    page: 'components/scoped-elements'
  },
  {
    phase: 'Runtime',
    message: 'Error: <acme-button> is an element of AcmeButton, which defined it first: create LegacyButton through a scope holding it, createComponent(LegacyButton, { scope, … })',
    page: 'components/scoped-elements'
  },
  {
    phase: 'Signals',
    message: 'Circular dependency detected while computing a Computed signal',
    page: 'signals/computed'
  },
  {
    phase: 'Signals',
    message: 'Error: Effects never settle: each one writes a signal another one reads, always with a new value. The page keeps answering, and they go on until a value stays the same.',
    page: 'signals/effects'
  },
  {
    phase: 'Signals',
    message: 'Xaendar: each run of this effect creates another effect, and the ones of its earlier runs still run. Read the signals in one effect, or create the inner one in a watch() and give what stops it to onCleanup.',
    page: 'signals/effects'
  },
  {
    phase: 'Signals',
    message: 'Cannot set value while signals are frozen',
    page: 'signals/options'
  },
  {
    phase: 'Signals',
    message: 'Cannot unwatch a signal that is not being watched',
    page: 'signals/effects'
  },
  {
    phase: 'Signals',
    message: 'Cannot watch something that is not a signal',
    page: 'signals/effects'
  },
  {
    phase: 'CLI',
    message: 'Tag <Widget> is not a valid custom element name. Custom element names must: …',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: 'Tag <font-face> is a reserved tag name and cannot be used as a custom element name.',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: '✖  Directory "user-card" already exists.',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: '✖  Invalid style option: styl. Use one of css, scss, sass, less.',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: '✖  Cannot create project: target directory is not empty: <path>',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: '✖  Cannot create project: <path> is not a directory',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: '✖  Cannot create project: <path> does not exist',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: '✖  Cannot create project: EACCES: permission denied, mkdir \'<path>\'',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: '✖  npm install failed. The project is written in <path>: run npm install there.',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: '✖  Cannot create project: ENOSPC: no space left on device, mkdir \'<path>\'',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: '✖  ENOENT: no such file or directory, open \'<path>\'',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: '✖  Cannot read <path>: Expected double-quoted property name in JSON at position 20 (line 3 column 1)',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: '✖  Invalid ssr.prerender in <path>: expected an array of strings, or true for every route of the table the entry exports.',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: '✖  Missing ssr.entry in <path>: expected the path of a module, without its extension.',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: '✖  Invalid generate.components.style in <path>: expected one of "css", "scss", "sass", "less".',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: '✖  Invalid libs["@acme/ui"].entries["./testing"] in <path>: expected src/testing.ts or src/testing/index.ts, where the paths of tsconfig.json lead @acme/ui/testing in the projects of the workspace.',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: '✖  The project does not render on the server: declare "ssr": { "entry": "src/entry-server" } in its xaendar.json.',
    page: 'tools/ssr/deployment'
  },
  {
    phase: 'CLI',
    message: '✖  Invalid ssr.entry in <path>: expected the path of a module, without its extension.',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'CLI',
    message: '✖  src/entry-server does not export render(url): export the function rendering a page on the server.',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'CLI',
    message: '✖  src/entry-server does not export routes, which "prerender": true reads: export the route table of the application.',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'CLI',
    message: '✖  The route /broken answers 503: fix the error of its page.',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'CLI',
    message: '✖  The page of the route /broken cannot be written: fix its error, below.',
    page: 'tools/ssr/deployment'
  },
  {
    phase: 'CLI',
    message: '✖  The route /broken is not written: the request api/orders failed (fetch failed: connect ECONNREFUSED 127.0.0.1:3000). Its page would show the error to everyone.',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'Build',
    message: 'The server answers the pages below /, the <base href> of index.html, while they load their files below /shop/, the base of Vite, where it finds none, unless a proxy removes that path: write <base href="/shop/" /> first in the <head> of index.html, and give renderPage() and renderToStream() the same base',
    page: 'tools/ssr/deployment'
  },
  {
    phase: 'CLI',
    message: '✖  Every route answers 404, rendered below /shop/: give the options of renderPage() in src/entry-server that base, or list routes of the application.',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'CLI',
    message: '✖  The route /data waits for a promise that never settles: nothing is left running that could settle it. Do not wait on the server for what only a browser does.',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'CLI',
    message: '✖  The folder of the build of the server, <path>/dist, holds the one of the browser, <path>/dist/client, which its build would empty: give ssr.outDir of xaendar.json a folder of its own.',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'CLI',
    message: '✖  The folder of the build of the server, <path>/src, holds the sources of the project, <path>/src, which its build would empty: give ssr.outDir of xaendar.json a folder of its own.',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'CLI',
    message: '✖  The folder of the build of @acme/ui, <path>/dist, holds the one of charts, <path>/dist/charts, which its build would empty: give each library an outDir of its own in the libs of xaendar.json.',
    page: 'tools/cli'
  },
  {
    phase: 'Build',
    message: 'The outDir <path>/src of the library <path>/libraries/ui holds files no build of the library wrote: the build empties it first. Choose a folder of its own, such as dist/<library>, or delete this one if nothing in it is needed',
    page: 'tools/cli'
  },
  {
    phase: 'Build',
    message: '@acme/ui uses the components or the directives of @acme/kit, which its package.json does not declare: its package would hold a copy of them, which an application using @acme/kit too would define twice. Add @acme/kit to the peerDependencies or to the dependencies of @acme/ui',
    page: 'tools/cli'
  },
  {
    phase: 'Build',
    message: 'The package of @acme/ui holds a copy of the code of clsx, which its package.json does not declare: an application using it too loads it twice. Add it to the dependencies or to the peerDependencies of @acme/ui, unless the copy is meant',
    page: 'tools/cli'
  },
  {
    phase: 'Build',
    message: '⚠  The types of @acme/ui import clsx, which its package.json does not declare: TypeScript may not find it in an application installing the library. Add it to the dependencies or to the peerDependencies of @acme/ui',
    page: 'tools/cli'
  },
  {
    phase: 'Build',
    message: '⚠  The package of @acme/ui depends on tslib@catalog:, which npm publish leaves as written: nobody could install the package. Write a version in the package.json of the library, or publish a catalog: one with pnpm from the root of the workspace',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: '✖  <path>/index.html holds no <!--xd-ssr-->: write it where the page renders its root component, and keep the comments of the page if it is minified.',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'CLI',
    message: '✖  <path>/index.html is missing: the server reads it as the template of its pages.',
    page: 'tools/ssr/deployment'
  },
  {
    phase: 'CLI',
    message: '✖  The route /../x leads outside of the build of the browser: write the path of a page of the application.',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'CLI',
    message: '✖  The route /users/..%2F holds a segment that is an encoded slash, backslash or NUL, or on Windows a colon: its page would be written into the folder of another route. Leave such values out of the paths to prerender.',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'CLI',
    message: '✖  The route /users/.. holds a dot segment (. or ..): its page would be written as the one of another route. Leave such values out of the paths to prerender.',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'CLI',
    message: '✖  The routes /search?q=tea and /search?q=mate are written into the same file, <path>: list one of them.',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'CLI',
    message: '✖  The route /favicon.ico names <path>, which the build of the browser holds: write the path of a page of the application.',
    page: 'tools/ssr/overview'
  },
  {
    phase: 'Parser',
    message: '[Parser] <h1> is marked with i18n but holds no text: a message is a text, which interpolations and elements may be written in, e.g. <h1 i18n>Hello, { name() }!</h1>',
    page: 'tools/internationalization'
  },
  {
    phase: 'Parser',
    message: '[Parser] A message holds only text, interpolations and elements: a block, a @let, a @render or a <template> cannot be written inside <p>, marked with i18n. Mark the content of each branch apart, e.g. @if (done()) { <span i18n>Done</span> }',
    page: 'tools/internationalization'
  },
  {
    phase: 'Parser',
    message: '[Parser] <b> cannot be marked with i18n inside the message of <p>: the message holds it, which a translation moves as it is. Mark the elements apart, or the one holding them only (an attribute of one can be marked, with i18n.title)',
    page: 'tools/internationalization'
  },
  {
    phase: 'Parser',
    message: '[Parser] i18n.title marks the attribute title, which <button> does not write: add title="…", the text of the message, e.g. <button i18n.title title="Close">',
    page: 'tools/internationalization'
  },
  {
    phase: 'Parser',
    message: '[Parser] i18n.onclick marks the attribute onclick of <button>, which is not a text for a page to show: its translation would be code or a restriction the browser applies, which a catalog must not write. Write it in the template alone',
    page: 'tools/internationalization'
  },
  {
    phase: 'Parser',
    message: '[Parser] "a b" is not a valid id of a message: write the id after @@ with letters, digits and _ . : - only, e.g. i18n="Greeting of the home page@@home.greeting"',
    page: 'tools/internationalization'
  },
  {
    phase: 'Parser',
    message: '[Parser] Attribute "i18n" is written more than once on <h1>',
    page: 'tools/internationalization'
  },
  {
    phase: 'Parser',
    message: '[Parser] i18n on <h1> must be static, e.g. i18n="description@@id": the message is the text of the template, a bound value is not known when it is compiled',
    page: 'tools/internationalization'
  },
  {
    phase: 'Parser',
    message: '[Parser] i18n of <h1> cannot be written by a branch: a message is written as a static attribute of the element, e.g. <h1 i18n="description">',
    page: 'tools/internationalization'
  },
  {
    phase: 'Parser',
    message: '[Parser] A <template> cannot be marked with i18n: a message is the content of an element, or one of its attributes. Mark the elements inside the template, e.g. <h1 i18n>…</h1>',
    page: 'tools/internationalization'
  },
  {
    phase: 'Parser',
    message: '[Parser] "I18N" is read by the parser of the browser in lower case, and a template names i18n so: write i18n',
    page: 'tools/internationalization'
  },
  {
    phase: 'Parser',
    message: '[Parser] A @plural needs its @other: write @other { … } between its braces',
    page: 'tools/internationalization'
  },
  {
    phase: 'Parser',
    message: '[Parser] A @case of a @plural takes a number written as it is, an integer or a decimal: write @case (0) { … }. To select on a text, write a @select',
    page: 'tools/internationalization'
  },
  {
    phase: 'Parser',
    message: '[Parser] "a b" is not a valid key of a @select: the message of the catalogs writes it as it is, so write letters, digits, _ and - only, e.g. @case (\'female\') { … }',
    page: 'tools/internationalization'
  },
  {
    phase: 'Parser',
    message: '[Parser] @case (1.0) is written twice in this @plural: write it once, as the first one is the one that is rendered',
    page: 'tools/internationalization'
  },
  {
    phase: 'Parser',
    message: '[Parser] The second parameter of a @plural is the i18n value of its message, a text between quotes: write @plural (count, \'cart items|shown in the header@@cart.header\') { … }',
    page: 'tools/internationalization'
  },
  {
    phase: 'Parser',
    message: '[Parser] A @select has no @one: its branches are @case, @other, e.g. @select (value) { @case … }',
    page: 'tools/internationalization'
  },
  {
    phase: 'Parser',
    message: '[Parser] A message holds only text, interpolations and elements: a @plural cannot be written inside a branch of a @plural. A @plural is a message of its own, its branches holding the whole text: write it around the elements, e.g. @plural (count()) { @one { One <b>item</b> } @other { { count() } <b>items</b> } }',
    page: 'tools/internationalization'
  },
  {
    phase: 'TypeChecker',
    message: 'Type \'"other"\' is not comparable to type \'"female" | "male"\'.',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: '[Transform] No translation of the message "greeting" in the catalog of "it": Add "greeting": "Hello, {INTERPOLATION}!" to it, translated',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: '[Transform] The translation of the message "greeting" in the catalog of "it" is not valid: - <problem> (column 5) …',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: '[Transform] The translation of the message "help" in the catalog of "it" gives the attribute href of <a> a URL running code, or loading a resource from an origin the message does not: javascript:…',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: '[Transform] The translation of the message "greeting" is a text in the catalog of "it": write it as one, "greeting": "Hello"',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: '[Transform] @xaendar/i18n reads no option "lang": its options are locale, catalog, missing, as in { locale: \'it\', catalog: { greeting: \'Ciao, {INTERPOLATION}!\' }, missing: \'warning\' }',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: '[Transform] msg marks a message of the code, and the ones a template writes are neither extracted nor translated. Write it in a getter or a method of the component and read that in the template, or mark the text with i18n',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: '[Transform] msgPlural marks a plural of the code, and the ones a template writes are neither extracted nor translated. Write a @plural block, or write it in a getter or a method of the component and read that in the template',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: 'msg marks the text of a template literal, as a tag: write msg`Hello, ${name}!` or msg({ id: \'greeting\' })`Hello, ${name}!`, never call it with a string nor use it as a value',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: 'A msg has no text to translate: write the words of the message in its template literal, e.g. msg`Hello, ${name}!`; a template literal of an interpolation only is the value itself',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: 'A msg is written inside the interpolation of another: its text is part of the message of the outer one. Write the inner message in a variable first: const unit = msg`km`; msg`${unit}`',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: 'msgPlural is called with the number, the text of each form and the options, and is never used as a value: write msgPlural(count, { one: `${count} file`, other: `${count} files` })',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: 'The form other of msgPlural is a text written there, \'like this\' or `like ${this}`, not a variable, an expression or a msg (the forms are one message, which msgPlural marks), as in { 0: \'No files\', one: `${count} file`, other: `${count} files` }',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: 'A msgPlural is written inside another message, and a language may need the whole sentence to change with the number. Write the sentence in each form: msgPlural(count, { one: `Delete ${count} file?`, other: `Delete ${count} files?` })',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: 'The option id of msg is a text written in the code, \'like this\', not a variable or an expression: the build reads it without running the code, as in msg({ id: \'greeting\' })`Hello',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: 'No translation of the message "greeting" in the catalog of "it": its text stays the one of the code. Add "greeting": "Hello" to it, translated',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: 'The i18n option of the plugin needs the package @xaendar/i18n, whose compiler extension writes the translations: add it to the project with the version of the other packages of Xaendar, xd add i18n',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: 'The i18n option of the plugin has the locale "x y", which is not a language tag (a BCP 47 tag, such as "it" or "pt-BR")',
    page: 'tools/internationalization'
  },
  {
    phase: 'CLI',
    message: '✖  Invalid i18n.locales["it"] in <path>: expected a path inside the folder of the project, as "locale/messages.it.json", not "../it.json".',
    page: 'tools/internationalization'
  },
  {
    phase: 'CLI',
    message: '✖  <path>/xaendar.json has no i18n section: add { "i18n": { "sourceLocale": "en", "locales": { "it": "locale/messages.it.json" } } }.',
    page: 'tools/internationalization'
  },
  {
    phase: 'CLI',
    message: '✖  @xaendar/i18n is not installed in this project: the messages are extracted with it. Install it with "xd add i18n".',
    page: 'tools/internationalization'
  },
  {
    phase: 'CLI',
    message: '✖  <file> is not a catalog: expected a JSON object of the id of each message and its translation, as { "home.title": "Ciao" }.',
    page: 'tools/internationalization'
  },
  {
    phase: 'CLI',
    message: '<file>:<line>: error: The translation of "home.title" is not valid (unknown-placeholder, column 8): …',
    page: 'tools/internationalization'
  },
  {
    phase: 'CLI',
    message: '<file>: warning: No translation of "home.title": Hello, {user_name}!',
    page: 'tools/internationalization'
  },
  {
    phase: 'CLI',
    message: '✖  2 errors: nothing was written, since the catalog would miss messages',
    page: 'tools/internationalization'
  },
  {
    phase: 'CLI',
    message: '<file>: error: Out of date: run xd extract-i18n to update it',
    page: 'tools/internationalization'
  },
  {
    phase: 'CLI',
    message: '<file>: error: "xx" is not one of the languages of the project (it, pt-BR): add it to i18n.locales of xaendar.json, or give another language with --locale',
    page: 'tools/internationalization'
  },
  {
    phase: 'CLI',
    message: '✖  --locale de: de is not a language of the project, whose xaendar.json builds en, it.',
    page: 'tools/internationalization'
  },
  {
    phase: 'CLI',
    message: '✖  --locale it: xaendar.json has no i18n section, so the project is built in no language: add { "i18n": { "sourceLocale": "en", "locales": { "it": "locale/messages.it.json" } } }.',
    page: 'tools/internationalization'
  },
  {
    phase: 'CLI',
    message: '✖  --locale it builds the application in one of its languages: the libraries of a workspace are built in none.',
    page: 'tools/internationalization'
  },
  {
    phase: 'CLI',
    message: '✖  The folder of the build, <path>, is the project or outside of it: with i18n each language is built into its own folder in it, give build.outDir of vite.config.ts a folder of the project, as dist.',
    page: 'tools/internationalization'
  },
  {
    phase: 'CLI',
    message: '✖  The base of the project, "./", is relative: with i18n each language is served below its own path, give base of vite.config.ts a path (/) or a URL.',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: '[Transform] The element ref #terms is declared by an element of a message, which a build holding every locale renders again when the language needs it: only the element and what it holds can read terms. Write the element out of the message to read it elsewhere',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: 'This msg is evaluated once, when its module is loaded: its text stays in the locale of that moment when the locale changes. Evaluate it where the text is read, in a function, a getter or a computed: const title = () => msg`…`',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: 'Cannot read locale/messages.it.json: The message "greeting" is not valid at column 27: …',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: 'virtual:xaendar-i18n, which <file> imports, holds the languages of a project speaking them all in one build: write "mode": "runtime" in the i18n section of its xaendar.json',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: 'The package @xaendar/i18n of the project, <file>, compiles no catalog, which the mode "runtime" of the i18n section of xaendar.json needs: update it with the other packages of Xaendar, `npx @xaendar/cli@latest update`',
    page: 'tools/internationalization'
  },
  {
    phase: 'Build',
    message: 'The base of the project, "./", is relative: each language is served below its own path, give base of vite.config.ts a path (/) or a URL, or set "url": "none" in the i18n section of xaendar.json',
    page: 'tools/internationalization'
  },
  {
    phase: 'Runtime',
    message: 'setLocale: "x y" is not a language tag',
    page: 'tools/internationalization'
  },
  {
    phase: 'Runtime',
    message: 'setLocale: the application has no locale for "fr": it has en, it',
    page: 'tools/internationalization'
  },
  {
    phase: 'Runtime',
    message: 'The locale "x y" of the page is not a language tag (a BCP 47 tag, such as "it" or "pt-BR"): choose it among the ones of the application, with negotiateLocale of @xaendar/common',
    page: 'tools/internationalization'
  },
  {
    phase: 'Runtime',
    message: '@xaendar/http: GET api/users/1 failed while the server rendered /users: HTTP 502 Bad Gateway for https://example.com/api/users/1',
    page: 'patterns/async-data'
  },
  {
    phase: 'Runtime',
    message: '@xaendar/http: the server resolves the relative URL "api/users" against the origin of the site, which the project does not give: set "ssr.origin" in xaendar.json, or give provideHttp(withServerOrigin(\'https://…\'))',
    page: 'patterns/async-data'
  },
  {
    phase: 'Runtime',
    message: '@xaendar/http: withServerOrigin() is called in the browser, which ignores it, while its JavaScript may show everyone the address it is given: give it to provideHttp() in the entry of the server alone (entry-server.ts)',
    page: 'tools/ssr/transfer-state'
  },
  {
    phase: 'Runtime',
    message: 'pathSegment(): ".." is not a segment of a path, whose URL would lead to another address',
    page: 'patterns/async-data'
  },
  {
    phase: 'Runtime',
    message: '@xaendar/common: a page requested /api/me, which no API answers: the request reached the server of the pages, which answered it with a 404. Check its URL, the proxy in front of the server, and the origin ssr.origin or withServerOrigin() gives',
    page: 'tools/ssr/deployment'
  },
  {
    phase: 'Runtime',
    message: '@xaendar/http: http://localhost:3000/api/me is requested without the cookies of the visitor, since the Cache-Control of /article lets a cache give the page to others: it shows what a guest gets, and the browser sends the request again. Give the request credentials: \'omit\' if its answer is the same for everyone, or the route a Cache-Control of private',
    page: 'patterns/async-data'
  },
  {
    phase: 'Runtime',
    message: '@xaendar/http: /article is sent with Cache-Control: no-store in place of cache-control: public, s-maxage=600, since a guard or an initializer requested http://localhost:3000/api/me for its visitor, whose answer a cache would give to others. Give the request credentials: \'omit\' if its answer is the same for everyone, or send it from a component',
    page: 'tools/ssr/deployment'
  },
  {
    phase: 'Runtime',
    message: '@xaendar/http: the cookies http://localhost:3000/api/basket sets do not reach the browser, since the page was sent before the answer: remove stream: true from the httpRequest() waiting for it',
    page: 'patterns/async-data'
  },
  {
    phase: 'Runtime',
    message: '@xaendar/http: the value of POST upload is not written into the page, and the browser loads it again: only a request whose body is text or JSON can be told from the others',
    page: 'patterns/async-data'
  },
  {
    phase: 'Runtime',
    message: '@xaendar/router: withBases() is given the base /it/ twice, for "it" and "en": the URL tells the variant by its base',
    page: 'patterns/router'
  },
  {
    phase: 'Runtime',
    message: '@xaendar/router: withBases() needs the base of one variant of the application at least',
    page: 'patterns/router'
  },
  {
    phase: 'Runtime',
    message: '@xaendar/router: switchBase() is given "fr", which is no key of the bases of withBases()',
    page: 'patterns/router'
  },
  {
    phase: 'CLI',
    message: '✖  --locale it: the project speaks every language in one build ("mode": "runtime" in the i18n section of xaendar.json): run the command without --locale.',
    page: 'tools/internationalization'
  },
  {
    phase: 'CLI',
    message: '✖  Invalid i18n.url in <path>: expected left out unless i18n.mode is "runtime": the builds of each language are always served below its prefix.',
    page: 'tools/internationalization'
  },
  {
    phase: 'CLI',
    message: 'error: option \'--i18n [mode]\' argument \'my-app\' is invalid. Give build (a build for each language) or runtime (one build holding every language), or write the name of the project before the option: xd new my-app --i18n.',
    page: 'tools/internationalization'
  },
  {
    phase: 'TypeChecker',
    message: 'No route matches "/usres/42". Did you mean "/users/:id"?',
    page: 'patterns/router'
  },
  {
    phase: 'Build',
    message: '"/users/new": never reached, the route "/users/:id" before it matches every path it would',
    page: 'patterns/router'
  },
  {
    phase: 'Build',
    message: '"/users/:name": the same path as a route before it, which always matches first',
    page: 'patterns/router'
  },
  {
    phase: 'Build',
    message: '"/docs/**/intro": the segments after "**" are never read, "**" takes the rest of the path',
    page: 'patterns/router'
  },
  {
    phase: 'Build',
    message: '"/old/:id": its redirectTo "/users/:user" reads ":user", which its path does not give',
    page: 'patterns/router'
  },
  {
    phase: 'Build',
    message: '"/users/:id?": ":id?" is a parameter named "id?": for an optional one write ":id" in a route nested in the one without it',
    page: 'patterns/router'
  },
  {
    phase: 'Build',
    message: '@acme/shout provides a compiler extension that is not loaded, since an extension runs code while the project is built: list it in compilerExtensions of xaendar.json if the templates of the project need it, "compilerExtensions": ["@acme/shout"]',
    page: 'tools/compiler-extensions'
  },
  {
    phase: 'Build',
    message: 'The compiler extension of @acme/icons (compilerExtensions of xaendar.json), <path>, is not valid: Extension "@acme/icons" describes a directive without the module and the name of its class, which tell it from another one with the same selector: write directives: [{ module: \'@acme/links\', name: \'LinkDirective\', check(argument, context) { … } }]',
    page: 'tools/compiler-extensions'
  },
  {
    phase: 'Build',
    message: 'The compiler extension of @acme/icons (compilerExtensions of xaendar.json), <path>, is not valid: Extension "@acme/icons" gives a module check that is not a function: write checkModule(module, context) { context.report({ message, span, severity: \'error\' }); }',
    page: 'tools/compiler-extensions'
  },
  {
    phase: 'Build',
    message: 'The signals of @acme/store, xaendar.signals of its package.json, are not an object: write the names the module exports, e.g. { "functions": ["store"], "types": ["Store"] }',
    page: 'tools/compiler-extensions'
  },
  {
    phase: 'Build',
    message: 'The compiler extension "@acme/icons" failed while checking the module: <message>',
    page: 'tools/compiler-extensions'
  },
  {
    phase: 'Build',
    message: 'Nothing declares --app-acent, and var() gives no other value: the declaration reading it has no effect. Did you mean --app-accent?',
    page: 'tools/design-tokens'
  },
  {
    phase: 'Build',
    message: 'Nothing declares --app-acent: var() always gives its other value. Did you mean --app-accent?',
    page: 'tools/design-tokens'
  },
  {
    phase: 'Build',
    message: 'Nothing reads --app-acent: the value given to it has no effect. Did you mean --app-accent?',
    page: 'tools/design-tokens'
  },
  {
    phase: 'Build',
    message: '--app-bg has a value only under .dark: elsewhere the declarations reading it have no effect. Declare it in :root too.',
    page: 'tools/design-tokens'
  },
  {
    phase: 'Build',
    message: '--app-bg is registered as a color with @property: its light-dark() is chosen where it is declared, so a part of the page with another color-scheme keeps the color of the page. Remove the @property, or declare the two colors in the rules of each theme.',
    page: 'tools/design-tokens'
  },
  {
    phase: 'Build',
    message: 'Cannot find src/token.css, which the design tokens list: write the path of a stylesheet from <path>, as src/tokens.css, or the one a package installed exports, as @acme/ui/tokens.css.',
    page: 'tools/design-tokens'
  },
  {
    phase: 'Build',
    message: 'Cannot find the folder ../ui, whose design tokens are to be checked: write its path from <path>.',
    page: 'tools/design-tokens'
  },
  {
    phase: 'Build',
    message: 'Cannot leave out android/**: exclude takes the paths of folders and files from <path>, not patterns.',
    page: 'tools/design-tokens'
  },
  {
    phase: 'Build',
    message: 'No page loads the design tokens: Vite links them only to a page it reads from an index.html. Write import \'virtual:design-tokens.css\'; in the layout of the pages.',
    page: 'tools/design-tokens'
  },
  {
    phase: 'Build',
    message: 'The custom properties cannot be checked: <message>',
    page: 'tools/design-tokens'
  },
  {
    phase: 'Build',
    message: '@acme/ui publishes design tokens no page loads: its components read custom properties without a value. Add "@acme/ui/tokens.css" to the tokens of xaendar.json, before your own.',
    page: 'tools/design-tokens'
  },
  {
    phase: 'Build',
    message: 'Cannot find <path>, which the tokens of the library @acme/ui list: write the path of a stylesheet from its folder, as src/tokens.css.',
    page: 'tools/design-tokens'
  },
  {
    phase: 'Build',
    message: 'The tokens of the library @acme/ui read ./a.woff2, a file its package does not hold: write its content in a data: URL, or an absolute URL.',
    page: 'tools/design-tokens'
  },
  {
    phase: 'Build',
    message: '✖  No xaendar.json found: run xd add inside a project.',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: '✖  The packages of the project are not installed: run npm install in <path>, then the command again.',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: '✖  This is xd 1.6.0, and the project has the version 1.5.2 of the packages of Xaendar, which work only with each other\'s same version: run the command with npx @xaendar/cli@1.5.2, or update the project first with npx @xaendar/cli@latest update.',
    page: 'tools/cli'
  },
  {
    phase: 'Build',
    message: '✖  xd add does not know "zod": it adds library, pwa and storybook, each with its own command, and the packages common, di, directives, forms, http, i18n, reactivity, router, router-directives, ssr.',
    page: 'tools/cli'
  },
  {
    phase: 'Build',
    message: '✖  No xaendar.json found: run xd add pwa inside a project.',
    page: 'tools/pwa'
  },
  {
    phase: 'Build',
    message: '✖  <path>/xaendar.json has "pwa" already.',
    page: 'tools/pwa'
  },
  {
    phase: 'Build',
    message: '[pwa] Browsers will not offer to install the application, because of manifest.webmanifest: its icon "icon-192.png" does not exist: add it to the public folder',
    page: 'tools/pwa'
  },
  {
    phase: 'Build',
    message: '[pwa] Every visitor downloads videos/intro.gif in advance (4.2 MB): add it to "lazy" to store it the first time it is used, to "exclude" to leave it to the network, to "include" if the application needs it to open.',
    page: 'tools/pwa'
  },
  {
    phase: 'Build',
    message: '[pwa] "include" has "models", which matches no file to store: write "models/**" for the files of a folder, "**/*.glb" for the ones of a type in any folder.',
    page: 'tools/pwa'
  },
  {
    phase: 'Build',
    message: 'Cannot find offline.html, the "offline" page of the plugin pwa, in <path>: write it in the public folder.',
    page: 'tools/pwa'
  },
  {
    phase: 'Build',
    message: 'The "offline" page of the plugin pwa is for the pages of the server ("pages": "network"): the ones of the application open without the network.',
    page: 'tools/pwa'
  },
  {
    phase: 'Build',
    message: 'Cannot find <path>, the "worker" of the plugin pwa: write its path from <path>, the root of Vite.',
    page: 'tools/pwa'
  },
  {
    phase: 'Build',
    message: 'The plugin pwa needs an index.html in the build for "pages": "shell", which <path> does not have: use "network" for pages the server answers.',
    page: 'tools/pwa'
  },
  {
    phase: 'Build',
    message: 'The "file" of the plugin pwa is a name, not sw/worker.js: the service worker has to be in the root of the build, since it answers for the pages and the files below its folder.',
    page: 'tools/pwa'
  },
  {
    phase: 'Build',
    message: 'The plugin pwa needs the files of the build on the origin of the pages, not on https://cdn.example.com/: browsers accept a service worker only from there, and it finds the files next to itself.',
    page: 'tools/pwa'
  },
  {
    phase: 'Runtime',
    message: 'Cannot store <url>: the server answers with something else than the file of the build.',
    page: 'tools/pwa'
  },
  {
    phase: 'Runtime',
    message: 'The service worker <url> could not be registered: the application works without it.',
    page: 'tools/pwa'
  },
  {
    phase: 'Runtime',
    message: 'The service worker <url> could not be installed: the application goes on without it, or with the version before. The console of the worker tells why.',
    page: 'tools/pwa'
  },
  {
    phase: 'Build',
    message: '✖  No xaendar.json found: run xd add storybook inside a project.',
    page: 'tools/storybook'
  },
  {
    phase: 'CLI',
    message: '✖  No xaendar.json found: run xd <command> inside a project.',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: '✖  Port <port> is already in use',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: 'The TypeScript configuration of the project cannot be read:',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: '✖  The build holds no page to serve: run xd build before xd preview, or xd prerender in a project with ssr, whose npm run serve renders each page on request.',
    page: 'tools/cli'
  },
  {
    phase: 'CLI',
    message: '✖  vite.config.ts: ReferenceError: prot is not defined',
    page: 'tools/cli'
  },
  {
    phase: 'Build',
    message: '✖  The project has Storybook already: <path>/.storybook exists.',
    page: 'tools/storybook'
  },
  {
    phase: 'Runtime',
    message: 'The story <id> has no component to render: add `component` to the default export of its file, or a `render` to the story',
    page: 'tools/storybook'
  },
  {
    phase: 'Runtime',
    message: 'The story <id> gives no value to "<input>", a required input of <Component>: add it to the args of the story, or to the ones of the default export of its file',
    page: 'tools/storybook'
  }
];
