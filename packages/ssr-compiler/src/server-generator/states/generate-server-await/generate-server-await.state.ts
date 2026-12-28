import { GeneratorContext, getBlockIdentifier, readsName, resolveExpression, type AwaitNode } from '@xaendar/compiler';
import type { ServerFunctionToProcess } from '../../types/server-function-to-process.type';
import type { ServerParent } from '../../types/server-parent.type';
import type { ServerTransitionResult } from '../../types/server-transition-result.type';
import { SERVER_RESOLVE_OPTIONS, toBlockFunction } from '../../utils/server-code/server-code.utils';

/**
 * Generates the code rendering an `@await` block on the server: `_ssrAwait` selects its branch from the resources it
 * lists, as the browser does, and renders it between the markers the browser finds the block by. The functions follow
 * the ones of the client: the one of the `@error` takes the error too, declared in its scope under the name the `@error`
 * gives it, when its content reads it; a branch the block lacks is `null`.
 *
 * @example
 * // @await (user) { … } @error (error) { … }
 * _ssrAwait(out, context, [this.user], await0, null, error0);
 *
 * @param node - The `@await` node.
 * @param parent - Where the block is rendered.
 * @param index - The index of the node among its siblings.
 * @param generatorContext - The generator context of the node.
 * @param _generateChildren - Unused: the content of the block is written by functions of its own.
 * @param last - Whether the block is the last node of its parent, written without the marker closing it, as the client
 *   renders it without anchor (see `isLastRenderedChild`).
 * @returns The code of the block, and the functions rendering its branches.
 */
export function generateServerAwait(node: AwaitNode, parent: ServerParent, index: string, generatorContext: GeneratorContext, _generateChildren?: unknown, last = false): ServerTransitionResult {
  const contentKey = getBlockIdentifier('await', parent.id, index);
  const functionsToProcess = new Map<string, ServerFunctionToProcess>([[contentKey, toBlockFunction(node, contentKey, parent, generatorContext, last)]]);
  const resources = node.resources.map(resource => resolveExpression(resource, generatorContext, SERVER_RESOLVE_OPTIONS).expression);

  const { loading, error } = node;
  let loadingKey = 'null';
  if (loading) {
    loadingKey = getBlockIdentifier('loading', parent.id, index);
    functionsToProcess.set(loadingKey, toBlockFunction(loading, loadingKey, parent, generatorContext, last));
  }

  let errorKey = 'null';
  if (error) {
    errorKey = getBlockIdentifier('error', parent.id, index);
    const { name } = error;
    const errorContext = new GeneratorContext(generatorContext);
    // As on the client, an error its content does not read is neither declared nor kept
    let precode: string | undefined;
    if (readsName(error.children, name, generatorContext.registry)) {
      errorContext.addIdentifier(name, 'variable');
      precode = `context[${errorContext.addressOf(name)!.slot}] = error;`;
    }

    functionsToProcess.set(errorKey, {
      fn: { node: error, context: errorContext, parent: { id: errorKey, tag: parent.tag, end: last }, precode },
      args: ['out', 'parentContext', 'error']
    });
  }

  return {
    pieces: [{ statement: `_ssrAwait(out, context, [${resources.join(', ')}], ${contentKey}, ${loadingKey}, ${errorKey}${last ? ', true' : ''});` }],
    functionsToProcess
  };
}
