import type { ExtensionErrorHandler } from '@xaendar/compiler';

/**
 * Told of an error an extension of the compiler throws from one of the functions it gives the editor, which is skipped:
 * the language server logs it, once., with the name of the extension and the one of the function (`editor.hover`, `editor.semanticTokens`, `directives.check`…).
 */
export type ExtensionErrorReporter = ExtensionErrorHandler;
