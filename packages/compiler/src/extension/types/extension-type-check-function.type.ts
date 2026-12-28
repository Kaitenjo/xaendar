import type { ExtensionNode } from '../../parser/types/nodes/extension-node.type';
import type { TypeCheckContext } from '../../type-checker/models/context/context';
import type { Line } from '../../type-checker/types/line.type';
import type { ProcessNode } from '../../type-checker/types/type-checker-process-node.type';

/**
 * Type-checks a node of an extension, as the type-check states of the compiler do: it returns the lines of the shim that
 * make TypeScript check the node, mapped onto the template (`mappedExpression`, `mapped`, `line`), its content through
 * `typeCheckScope`.
 *
 * @param node - The node.
 * @param processNode - Type-checks a node of its content.
 * @param context - The scope the node is in.
 * @returns The lines of the shim.
 */
export type ExtensionTypeCheckFunction = (node: ExtensionNode, processNode: ProcessNode, context: TypeCheckContext) => Line[];
