import type { ExtensionRegistry } from '../../extension/registry/extension-registry.model';
import type { ExtensionWarning } from '../../extension/types/extension-warning.type';
import type { ContextCache } from '../../types/context-cache.type';

/**
 * The function generating the code of a template for the server: `compileServer` of `@xaendar/ssr-compiler`, which the
 * compiler does not depend on.
 */
export type ServerCompiler = (input: string, options: { signals: string[], cache: ContextCache, extensions?: ExtensionRegistry, extensionOptions?: Readonly<Record<string, unknown>>, onWarning?: (warning: ExtensionWarning) => void }) => Promise<string>;
