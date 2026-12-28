import type { ExtensionNode, GeneratorContext } from '@xaendar/compiler/extension';
import type { ServerParent } from './server-parent.type';

/**
 * A function the server generator writes at module level for the content of a branch: `ServerFunctionToProcess` of
 * `@xaendar/ssr-compiler`, which the extension does not depend on, so that it describes the part it gives.
 */
export type ServerFunction = {
  /**
   * What the function renders.
   */
  readonly fn: {
    /**
     * The node whose children the function renders.
     */
    readonly node: ExtensionNode;
    /**
     * The generator context of the scope of the function.
     */
    readonly context: GeneratorContext;
    /**
     * Where its nodes are rendered.
     */
    readonly parent: ServerParent;
  };
  /**
   * The names of the parameters of the function, in order.
   */
  readonly args: readonly string[];
};
