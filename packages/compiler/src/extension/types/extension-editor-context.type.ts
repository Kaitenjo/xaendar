/**
 * Where the editor proposes the keyword of an extension: `content` in the content of a template, `binding` among the
 * bindings of a tag, `{ after }` right after a block of the extension of a kind, or after one of the blocks following it.
 */
export type ExtensionEditorContext = 'content' | 'binding' | { after: string };
