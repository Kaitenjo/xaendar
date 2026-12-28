import { GeneratorContext, getBlockIdentifier, toBranchNode, toStringLiteral, type ExtensionNode } from '@xaendar/compiler/extension';
import type { ServerFunction } from '../types/server-function.type';
import type { ServerParent } from '../types/server-parent.type';
import type { ServerResult } from '../types/server-result.type';
import { declareBlockSelector } from '../utils/block-selector/block-selector.utils';
import { orderBranches } from '../utils/i18n-block/i18n-block.utils';

/**
 * Generates the code of a `@plural` or a `@select` for the server (the `serverGenerator` function of both), selecting the
 * branch as the client does: the selector function of the module (see `declareBlockSelector`), called once, returns the
 * position of the branch among the ones in canonical order. The branch is written between the markers of the browser, as
 * the ones of a `@switch`: `<!--xd-switch:i-->`, `i` its position, or `<!--xd-switch-->` when no branch is selected (a
 * `null` or `undefined` value), and `<!--/xd-switch-->`, unless the block is the last node of its parent.
 *
 * The signature is the one of `ServerExtensionFunction` of `@xaendar/ssr-compiler`, which this package does not depend on.
 *
 * @example
 * // @plural (count()) { @one { One } @other { { count() } } }
 * {
 *   const __index = div0__plural0$selector.call(this, context);
 *   if (__index === 0) {
 *     out.push('<!--xd-switch:0-->');
 *     div0__pluralBranch0_0.call(this, out, context);
 *   } else if (__index === 1) {
 *     out.push('<!--xd-switch:1-->');
 *     div0__pluralBranch0_1.call(this, out, context);
 *   } else {
 *     out.push('<!--xd-switch-->');
 *   }
 * }
 * out.push('<!--/xd-switch-->');
 *
 * @param node - The node of the block.
 * @param parent - Where the branches are rendered.
 * @param index - The position of the node among its siblings.
 * @param generatorContext - The generator context of the node.
 * @param _generateChildren - Unused: the content of a branch is written by a function of its own.
 * @param last - Whether the block is the last node of its parent.
 * @returns The code of the node, and the functions rendering its branches.
 */
export function generateServerI18nBlock(node: ExtensionNode, parent: ServerParent, index: string, generatorContext: GeneratorContext, _generateChildren?: unknown, last = false): ServerResult {
  const key = getBlockIdentifier(node.kind, parent.id, index);
  const ordered = orderBranches(node);
  // The globals of the browser are read from `globalThis` on the server
  const selector = declareBlockSelector(node, ordered, `${key}$selector`, generatorContext, { browserGlobals: 'globalThis' });
  const functionsToProcess = new Map<string, ServerFunction>();
  const lines = [`const __index = ${selector.name}.call(this, context);`];
  for (let i = 0; i < ordered.length; i++) {
    const branchKey = getBlockIdentifier(`${node.kind}Branch`, parent.id, `${index}_${i}`);
    functionsToProcess.set(branchKey, {
      fn: { node: toBranchNode(node, ordered[i].branch), context: new GeneratorContext(generatorContext), parent: { id: branchKey, tag: parent.tag, end: last } },
      args: ['out', 'parentContext']
    });
    lines.push(
      `${i ? '} else if' : 'if'} (__index === ${i}) {`,
      `  out.push(${toStringLiteral(`<!--xd-switch:${i}-->`)});`,
      `  ${branchKey}.call(this, out, context);`
    );
  }

  // The `@other` is required: the block has a branch, and renders none for a value that is not there
  lines.push('} else {', `  out.push(${toStringLiteral('<!--xd-switch-->')});`, '}');
  const pieces: ServerResult['pieces'] = [{ statement: ['{', ...lines.map(text => `  ${text}`), '}'].join('\n') }];
  if (!last) {
    pieces.push({ html: '<!--/xd-switch-->' });
  }

  return { pieces, functionsToProcess };
}
