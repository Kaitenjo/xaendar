/**
 * Matches the modules of a project the compiler extensions may transform: TypeScript and JavaScript files, with or without
 * JSX (`.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs`, `.cjs`), as Vite serves them.
 */
export const MODULE_FILE_RE = /\.[cm]?[jt]sx?$/;

/**
 * Matches the path of a file of an installed package, which no extension transforms.
 */
export const NODE_MODULES_RE = /(?:^|\/)node_modules\//;
