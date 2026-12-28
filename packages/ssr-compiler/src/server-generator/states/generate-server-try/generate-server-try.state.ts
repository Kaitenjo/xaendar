import { GeneratorContext, getBlockIdentifier, readsName, type TryNode } from '@xaendar/compiler';
import type { ServerParent } from '../../types/server-parent.type';
import type { ServerTransitionResult } from '../../types/server-transition-result.type';
import { toBlockFunction } from '../../utils/server-code/server-code.utils';

/**
 * Generates the code rendering a `@try` block on the server: `_ssrTry` renders its content, or its `@catch` when the
 * content throws, between the markers the browser finds the block by. The functions follow the ones of the client: the
 * one of the `@catch` takes the error too, declared in its scope as a value under the name the `@catch` gives it, when
 * its content reads it.
 *
 * @param node - The try node.
 * @param parent - Where the block is rendered.
 * @param index - The index of the node among its siblings.
 * @param generatorContext - The generator context of the node.
 * @param _generateChildren - Unused: the content of the block is written by functions of its own.
 * @param last - Whether the block is the last node of its parent, written without the marker closing it, as the client
 *   renders it without anchor (see `isLastRenderedChild`).
 * @returns The code of the block, and the functions rendering its content and its `@catch`.
 */
export function generateServerTry(node: TryNode, parent: ServerParent, index: string, generatorContext: GeneratorContext, _generateChildren?: unknown, last = false): ServerTransitionResult {
  const contentKey = getBlockIdentifier('try', parent.id, index);
  const catchKey = getBlockIdentifier('catch', parent.id, index);

  const { name } = node.catch;
  const catchContext = new GeneratorContext(generatorContext);
  // As on the client, an error its content does not read is neither declared nor kept
  let precode: string | undefined;
  if (readsName(node.catch.children, name, generatorContext.registry)) {
    catchContext.addIdentifier(name, 'value');
    precode = `context[${catchContext.addressOf(name)!.slot}] = error;`;
  }

  return {
    pieces: [{ statement: `_ssrTry(out, context, ${contentKey}, ${catchKey}${last ? ', true' : ''});` }],
    functionsToProcess: new Map([
      [contentKey, toBlockFunction(node, contentKey, parent, generatorContext, last)],
      [catchKey, {
        fn: { node: node.catch, context: catchContext, parent: { id: catchKey, tag: parent.tag, end: last }, precode },
        args: ['out', 'parentContext', 'error']
      }]
    ])
  };
}
