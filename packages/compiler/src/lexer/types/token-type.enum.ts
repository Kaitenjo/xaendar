/**
 * Discriminant values that identify the type of each token emitted by the lexer.
 */
export enum TokenType {
  /**
   * A plain text node between tags or at the top level.
   */
  TEXT,
  /**
   * The name portion of an opening tag, e.g. `div` in `<div`.
   */
  TAG_OPEN_NAME,
  /**
   * A self-closing tag marker `/>`.
   */
  TAG_SELF_CLOSE,
  /**
   * The closing `>` of an opening tag.
   */
  TAG_OPEN_END,
  /**
   * The name portion of a closing tag, e.g. `div` in `</div>`.
   */
  TAG_CLOSE_NAME,
  /**
   * An HTML attribute
   */
  ATTRIBUTE,
  /**
   * An HTML attribute literal value
   */
  ATTRIBUTE_VALUE,
  /**
    * A DOM event name declared in a binding like `(eventName)="handler()"`.
   */
  EVENT,
  /**
   * The event handler name declared in a binding like `(eventName)="handler()"`.
   */
  EVENT_HANDLER,
  /**
   * An event parAmeter included in a event call '()'
   */
  EVENT_PARAMETER,
  /**
   * A JavaScript expression interpolation enclosed in `{ }`.
   */
  INTERPOLATION_EXPRESSION,
  /**
   * Opening keyword of an `@if` directive.
   */
  IF,
  /**
   * Opening keyword of a `@for` directive.
   */
  FOR,
  /**
   * Opening keyword of an `@else` branch.
   */
  ELSE,
  /**
   * Opening keyword of an `@else if` branch.
   */
  ELSE_IF,
  /**
   * Opening keyword of a `@switch` directive.
   */
  SWITCH,
  /**
   * Opening keyword of a `@case` branch.
   */
  CASE,
  /**
   * Opening keyword of a `@default` branch.
   */
  DEFAULT,
  /**
   * The condition expression `(...)` associated with a flow-control directive.
   */
  CONDITION,
  /**
   * The opening `{` of a flow-control block body.
   */
  BLOCK_OPEN,
  /**
   * The closing `}` of a flow-control block body.
   */
  BLOCK_CLOSE,
  /**
   * An import statement, e.g. `@import 'module'`.
   */
  IMPORT,
  /**
   * The path specified in an import statement, e.g. `'module'` in `@import 'module'`.
   */
  IMPORT_PATH,
  /**
   * A directive, e.g. `@@myDirective` in `<div @@myDirective(display="block") />`.
   */
  DIRECTIVE,
  /**
   * The end of a directive, e.g. `")"` in `<div @@myDirective(display="block") />`.
   */
  DIRECTIVE_CLOSE,
  /**
   * A structural directive, e.g. `*hasRole` in `<div *hasRole(role="admin") />`.
   * Its end is marked by a DIRECTIVE_CLOSE token, exactly like the one of a directive.
   */
  STRUCTURAL_DIRECTIVE,
  /**
   * An element ref, e.g. `#name` in `<input #name />`.
   */
  ELEMENT_REF,
  /**
   * The declaration of a template on a `<template>`, its name and its parameters, e.g. `row(item: Item)` in
   * `<template row(item: Item)>`.
   */
  TEMPLATE_DECLARATION,
  /**
   * Opening keyword of a `@render`, e.g. `@render` in `@render row(item)`.
   */
  RENDER,
  /**
   * The call of a template after `@render`, e.g. `row(item)` in `@render row(item)`.
   */
  RENDER_CALL,
  /**
   * Opening keyword of a `@let`, e.g. `@let` in `@let total = price() * quantity();`.
   */
  LET,
  /**
   * The declaration after `@let`, e.g. `total = price() * quantity();` in `@let total = price() * quantity();`.
   */
  LET_DECLARATION,
  /**
   * Opening keyword of a `@hydrate` block, e.g. `@hydrate` in `@hydrate (visible) { … }`.
   */
  HYDRATE,
  /**
   * Opening keyword of a `@client` block, e.g. `@client` in `@client { … }`.
   */
  CLIENT,
  /**
   * Opening keyword of a `@placeholder` block, e.g. `@placeholder` in `@placeholder { … }`.
   */
  PLACEHOLDER,
  /**
   * Opening keyword of a `@try` block, e.g. `@try` in `@try { … } @catch (error) { … }`.
   */
  TRY,
  /**
   * Opening keyword of a `@catch` block, e.g. `@catch` in `@catch (error) { … }`.
   */
  CATCH,
  /**
   * Opening keyword of a `@defer` block, e.g. `@defer` in `@defer (idle) { … }`.
   */
  DEFER,
  /**
   * Opening keyword of a `@loading` block, e.g. `@loading` in `@loading { … }`.
   */
  LOADING,
  /**
   * Opening keyword of an `@error` block, e.g. `@error` in `@error (error) { … }`.
   */
  ERROR,
  /**
   * Opening keyword of an `@empty` block, following the block of a `@for`, e.g. `@empty` in `@empty { … }`.
   */
  EMPTY,
  /**
   * The type an interpolation or a parameter of an event handler is cast to, following the INTERPOLATION_EXPRESSION or
   * the EVENT_PARAMETER token, e.g. `string` in `{ value() as string }`.
   */
  CAST,
  /**
   * Opening keyword of an `@await` block, e.g. `@await` in `@await (user) { … }`.
   */
  AWAIT,
  /**
   * A token of a compiler extension, which tells the extension and the kind of the token (see `ExtensionToken`): the
   * extensions name their tokens with strings, so that this enum stays as it is.
   */
  EXTENSION,
  /**
   * Sentinel token emitted when the end of the input is reached.
   */
  EOF
}
