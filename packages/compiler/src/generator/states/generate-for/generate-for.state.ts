import { ForNode } from '../../../parser/types/nodes/for-node.type';
import { GeneratorContext } from '../../context/context';
import type { GeneratorFunctionToProcess } from '../../types/generator-function-to-process.type';
import { GeneratorTransitionFunctionReturnType } from '../../types/generator-transition-function-return-type.type';
import { allocateBlockSlot, appendBlockPosition, appendContainer, getContentAnchor } from '../../utils/block-position/block-position.utils';
import { getReadForVariables, writeIterationVariables } from '../../utils/for-reads/for-reads.utils';
import { getBlockIdentifier, getTextIdentifier, joinVariables, resolveExpression } from '../../utils/generator/generator.utils';
import { declareExpression } from '../../utils/module-code/module-code.utils';
import { resolveImplicit, resolveTrack } from '../../utils/track/track.utils';

/**
 * Generates code for a `@for` iteration node.
 *
 * Emits a call of `_for` receiving a constant of the module (`for0$for`, see `ForConfig` of the runtime): the functions
 * of the module computing the items and the key of an item, which the runtime calls with the component and the context,
 * and the function rendering the body of an item, which declares the item and the implicit variables the body reads (see
 * {@link getReadForVariables}) as values, by `_iterationVariables`, and returns the context of the item. The variables
 * are the same for every item: they are declared once, as a constant of the module (see
 * {@link writeIterationVariables}), which the constant of the `@for` and the function read. The body reads them from the
 * first slots of its scope, without calling them:
 *
 * ```javascript
 * // @for (row of rows(); track row.id; i = $index) { <td>{ i } { row.name }</td> }
 * const for0Variables = { used: ['item', '$index'], ids: [0, 1] };
 * const for0$for = { items: for0$items, track: for0$track, block: for0, variables: for0Variables, update: _runFor, effect: 0 };
 *
 * _for(parent, context, null, for0$for);
 *
 * function for0$items(context) { return this.rows(); }
 * function for0$track(context, row) { return row.id; }
 *
 * function for0(for0, parentContext, items0, i0, anchor, nodeStrategy) {
 *   const context = _scope(parentContext, _layout0, nodeStrategy);
 *   _iterationVariables(context, items0, i0, for0Variables);
 *   // ... child nodes, reading _read(context, 0, 6) and _read(context, 0, 5)
 *   return context;
 * }
 * ```
 *
 * A body reading no variable has no constant of its variables: `_iterationVariables` is not called, and the constant of
 * the `@for` lists none.
 *
 * The iterable expression is resolved through the active {@link GeneratorContext}
 * like any other template expression. A numeric iterable `n` is turned into
 * `0, 1, ..., n - 1` at runtime by `_for`. When the `item of` part is omitted
 * no item alias is declared, and the item parameter of the track function is `_`.
 * The track function takes the context of the `@for`, then the item and the implicit variables, as values, up to the
 * last one the track expression reads (see `resolveTrack`); its context is `__context` when the item or an alias is named `context`. When the iterable or the track expression read variables of the enclosing scopes, the constant
 * of the `@for` lists their identifiers, so that it runs again when they change.
 *
 * @param node - The `ForNode` to process.
 * @param parentNode - Variable name of the parent DOM node.
 * @param index - Base variable name prefix used for child nodes and
 *   to produce a unique loop counter identifier.
 * @param generatorContext - The enclosing scope context.
 * @param anchor - The node the items are inserted before, `null` to append them.
 * @param _separated - Unused: a block is never separated from a text.
 * @param last - Whether the block is the last node of its parent, which needs no anchor (see `isLastRenderedChild`). The body of an item keeps
 *   its anchor whatever its position: the items move, the last one becoming another.
 * @returns The `_for` call, and the function rendering the body of an item to generate.
 */
export async function generateFor(node: ForNode, parentNode: string, index: string, generatorContext: GeneratorContext, anchor: string | null, _separated = false, last = false): Promise<GeneratorTransitionFunctionReturnType> {
  const retVal: GeneratorTransitionFunctionReturnType = {
    code: [],
    functionsToProcess: new Map()
  }

  const iterable = resolveExpression(node.iterableExpression, generatorContext);

  const itemsName = getTextIdentifier('items', parentNode, index);
  const counterName = getTextIdentifier('i', parentNode, index);

  const forContext = new GeneratorContext(generatorContext);

  /*
    Only the variables the body reads are declared for each item, as values: the item and the implicit variables,
    updated when the row is reused for a new item with the same key or at another index
  */
  const read = getReadForVariables(node, generatorContext.registry);
  const readNames = read.map(variable => variable === 'item' ? node.itemAlias! : resolveImplicit(node, variable));
  for (let i = 0; i < readNames.length; i++) {
    forContext.addIdentifier(readNames[i], 'variable');
  }

  // The variables, the same for every item, are a constant of the module, read by the @for and by _iterationVariables
  const forKey = getBlockIdentifier('for', parentNode, index);
  const fn: GeneratorFunctionToProcess['fn'] = {
    node,
    parentNode: forKey,
    context: forContext,
    anchor: 'anchor'
  };
  const members = new Array<string>();
  if (read.length) {
    const variables = generatorContext.declareConstant(`${forKey}Variables`, writeIterationVariables(read, readNames.map(name => forContext.idOf(name)!)));
    fn.precode = `_iterationVariables(context, ${itemsName}, ${counterName}, ${variables});`;
    members.push(`variables: ${variables}`);
  }

  retVal.functionsToProcess!.set(forKey, { fn, args: [forKey, 'parentContext', itemsName, counterName, 'anchor', 'nodeStrategy'] });

  // The track expression is a function written where the @for is, outside of the context of its rows
  const track = resolveTrack(node, generatorContext);
  const reads = generatorContext.getReads(joinVariables(iterable.variables, track.variables));
  members.unshift(
    `items: ${declareExpression(generatorContext, `${forKey}$items`, iterable.expression)}`,
    `track: ${declareExpression(generatorContext, `${forKey}$track`, track.expression, track.parameters)}`,
    `block: ${forKey}`
  );
  // The content of the @empty is a scope of its own in the one of the @for, reading none of its variables, which does not move
  if (node.empty) {
    const emptyKey = getBlockIdentifier('empty', parentNode, index);
    members.push(`empty: ${emptyKey}`);
    retVal.functionsToProcess!.set(emptyKey, {
      fn: { node: node.empty, parentNode: emptyKey, context: new GeneratorContext(generatorContext), anchor: getContentAnchor(last) },
      args: [emptyKey, 'parentContext', 'anchor', 'nodeStrategy']
    });
  }

  if (reads) {
    members.push(`reads: ${reads}`);
  }

  appendBlockPosition(members, last, allocateBlockSlot(generatorContext, last));
  appendContainer(members, generatorContext);
  const config = generatorContext.declareBinding(`${forKey}$for`, members, '_runFor', false)!;
  retVal.code.push(`_for(${parentNode}, context, ${anchor}, ${config});`);

  return retVal
}
