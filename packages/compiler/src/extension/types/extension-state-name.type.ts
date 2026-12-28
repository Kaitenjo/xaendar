/**
 * The qualified name of a lexer state of an extension: the name of the extension, a colon and the name of the state
 * (`fake:count`), which never is the name of a state of the compiler.
 */
export type ExtensionStateName = `${string}:${string}`;
