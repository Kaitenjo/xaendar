/**
 * An attribute, or the value of one, an extension proposes (`ExtensionEditor.attributes`).
 */
export type ExtensionAttributeCompletion = {
  /**
   * The text proposed: the name of the attribute, or its value.
   */
  readonly name: string;
  /**
   * What it is, shown beside it.
   */
  readonly detail?: string;
  /**
   * The snippet inserted for it, in the syntax of the editor's snippets (`$1`, `${1:placeholder}`), `name` by default.
   */
  readonly insert?: string;
  /**
   * Whether the completions are proposed again once it is inserted, at its first tab stop: a name followed by the quotes of
   * its value.
   */
  readonly retrigger?: boolean;
};
