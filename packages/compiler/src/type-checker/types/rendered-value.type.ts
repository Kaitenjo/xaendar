/**
 * An expression of a template whose value TypeScript accepts whatever it is: a signal or a function there is one the
 * template forgot to call, an object is one it cannot write, and a listener only reading a signal does nothing (see `getBindingDiagnostics` of
 * `@xaendar/language-core`).
 */
export type RenderedValue = {
  /**
   * The offset of the template the expression starts at, the one of the whole binding for a listener.
   */
  readonly start: number;
  /**
   * How the template uses the value: a `text` it writes, in a text or an attribute, the string of the `class`, the `style`
   * or the `part` of an element, a `condition` whose truth alone
   * matters (`class.on`), where a function that may be missing says something, or the call of the `listener` of an event.
   */
  readonly role: 'text' | 'class' | 'style' | 'part' | 'condition' | 'listener';
};
