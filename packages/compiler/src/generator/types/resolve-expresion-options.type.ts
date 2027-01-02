import type { Identifier, Node } from 'typescript';

/**
 * Options for resolving an expression during code generation.
 */
export type ResolveExpressionOptions = {
  /**
   * The name of the resolver function to use for resolving the expression.
   */
  resolver?: string,
  /**
   * Whether to keep the syntax of TypeScript in the resolved expression: the non-null assertions (`value!`) and the casts
   * (`value as Date`). They are TypeScript only: dropped from the JavaScript code, kept in the type-check code.
   */
  preserveTypeScript?: boolean,
  /**
   * Returns the constant holding the value of a signal an `@if` narrows, given the path it is called by (`users.user`), which a call of the signal without arguments
   * is read through, the call written before the access it starts: `(root.user(), __if12_user.address)`. Only the
   * type-check code narrows the signals.
   */
  narrowedSignal?: (name: string) => string | undefined,
  /**
   * Whether a signal several operands of a `? :`, a `&&`, a `||` or a `??` call is read through a constant, so that
   * TypeScript narrows it in `user() ? user().name : ''`. Only the type-check code does.
   */
  narrowsRepeatedReads?: boolean,
  /**
   * Tells whether a node is the access a `switch` tells the types of its object apart by (`item().kind`): the calls of the
   * narrowed signals are written before its object (`(root.item(), __if12_item).kind`), TypeScript narrowing the object
   * only when the whole expression of the `switch` is an access.
   */
  isDiscriminant?: (node: Node) => boolean,
  /**
   * Tells whether a node is the whole condition of an `@if`: TypeScript reads there what an optional chain tells of a
   * narrowed signal, in some forms only when the calls are written in its operands (see `tellsOnlyInPlace`).
   */
  isCondition?: (node: Node) => boolean,
  /**
   * The object the global identifiers of the browser that ECMAScript does not define are read from, e.g. `globalThis`:
   * the code rendering on the server reads `globalThis.document`, `undefined` there, where `document` would throw a
   * `ReferenceError`. A member of the component named like one of them keeps shadowing it. They are left as written
   * when omitted.
   */
  browserGlobals?: string,
  /**
   * Receives the identifier of each call of a variable of the template (`row()` of an item `row`), which reads its
   * value without calling it: the type-check code collects them, to tell why TypeScript rejects the call of a variable
   * whose value is not a function.
   */
  variableCall?: (callee: Identifier) => void
}
