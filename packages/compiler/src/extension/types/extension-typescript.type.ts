/**
 * The TypeScript the tool running an extension gives it (see `ExtensionModuleContext.typescript`), the module itself:
 * an extension never imports `typescript`, so that it reads and writes code with the very version the project builds
 * with, and the language server and the build bundle no second copy of it.
 */
export type ExtensionTypescript = typeof import('typescript');
