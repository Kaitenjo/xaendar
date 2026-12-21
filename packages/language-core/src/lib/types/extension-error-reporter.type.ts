/**
 * Told of an error an extension of the compiler throws from one of the functions it gives the editor, which is skipped:
 * the language server logs it, once.
 *
 * @param error - What the function threw.
 * @param extension - The name of the extension.
 * @param hook - The name of the function (`editor.hover`, `editor.semanticTokens`…).
 */
export type ExtensionErrorReporter = (error: unknown, extension: string, hook: string) => void;
