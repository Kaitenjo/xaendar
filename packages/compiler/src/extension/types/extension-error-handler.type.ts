/**
 * Told what a function of an extension throws, by the tools that go on without it.
 *
 * @param error - What it threw.
 * @param extension - The name of the extension.
 * @param hook - The name of the function (`directives.check`).
 */
export type ExtensionErrorHandler = (error: unknown, extension: string, hook: string) => void;
