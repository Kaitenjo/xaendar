/**
 * Where the editor proposes the keyword of an extension: `content` in the content of a template, `binding` among the
 * bindings of a tag, `{ after }` right after a block of the extension of a kind (or of one of the kinds), or after one
 * of the blocks following it, `{ inside }` between the braces of a block of a kind (or of one of the kinds) whose body
 * is its branches.
 */
export type ExtensionEditorContext = 'content' | 'binding' | { after: string | readonly string[] } | { inside: string | readonly string[] };
