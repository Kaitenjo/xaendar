import type { ASTNode } from '../../parser/types/ast.type';
import type { ExtensionTransformContext } from './extension-transform-context.type';

/**
 * Transforms the nodes of a template before its code is generated, in `compile` and `compileServer` (never for the
 * type-check or the editor, which read the template as it is written): the nodes the extension returns are the ones both
 * generators write. It runs only for the extensions `CompileOptions.extensionOptions` has an entry for, in the order of the
 * registry, each given what the one before returned.
 *
 * The nodes are the compilation's own, parsed again for it: the function may change them and return them, or return
 * others. A node it adds carries the span of the one it replaces, so that the errors of the generators and the code they
 * write keep pointing at what the template writes.
 *
 * @param ast - The top-level nodes of the template.
 * @param context - The options of the extension, the source of the template, the registry and how to report a problem.
 * @returns The nodes to generate.
 * @throws An `Error`, whose `cause` is the span it is about, when the options or the template do not allow the transform.
 */
export type ExtensionTransformFunction = (ast: ASTNode[], context: ExtensionTransformContext) => ASTNode[];
