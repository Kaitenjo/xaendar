import type { ExtensionRegistry } from '../../extension/registry/extension-registry.model';
import type { ContextCache } from '../../types/context-cache.type';

/**
 * The function generating the code of a template for the server: `compileServer` of `@xaendar/ssr-compiler`, which the
 * compiler does not depend on.
 */
export type ServerCompiler = (input: string, options: { signals: string[], cache: ContextCache, extensions?: ExtensionRegistry }) => Promise<string>;
