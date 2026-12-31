import type { RenderNode } from '../../../parser/types/nodes/render-node.type';
import { getRenderedTemplate } from '../../../utils/render-target/render-target.utils';
import { GeneratorContext } from '../../context/context';
import type { GeneratorTransitionFunctionReturnType } from '../../types/generator-transition-function-return-type.type';
import { allocateBlockSlot, appendBlockPosition, appendContainer } from '../../utils/block-position/block-position.utils';
import { getBlockIdentifier, isPlainExpression, joinVariables, resolveExpression } from '../../utils/generator/generator.utils';
import { declareExpression } from '../../utils/module-code/module-code.utils';

/**
 * Generates the code rendering an instance of a template, e.g. `@render row(item, $index)`: a `_renderTemplate(...)`
 * call receiving a constant of the module (`div0__render1$render`, see `RenderTemplateConfig` of the runtime) holding
 * the constant of the template, how many scopes up the scope declaring it is, whose variables the content of the
 * instance reads, and the function of the module computing the values of the arguments, which the runtime calls with
 * the component and the context, again when a signal or a variable of the template it reads changes, updating the
 * parameters of the instance instead of rendering it again. When the arguments read variables of the enclosing scopes,
 * the constant lists their identifiers. Arguments made only of variables, literals and operators are marked `plain`: the
 * content of the instance cannot change them, and the runtime does not look for it.
 *
 * @example
 * // @render row(item, $index)
 * const div0__render1$render = { template: template_row_12$template, depth: 1, args: div0__render1$args, plain: true, reads: _reads0, update: _runRender, effect: 0 };
 * _renderTemplate(div0, context, null, div0__render1$render);
 *
 * function div0__render1$args(context) { return [_read(context, 0, 6), _read(context, 0, 7)]; }
 *
 * A `@render` calling an expression (`@render rowTemplate()(item)`, or the name of a variable or of a member holding a
 * template) is a block, a `_renderTemplateRef(...)` call whose constant (`RenderTemplateRefConfig`) names a function of
 * the module computing the template instead (`ref: div0__render1$ref`), a template read as a value (see `_templateRef`),
 * computed again like the arguments: the runtime replaces the instance when it changes, before the anchor of the block.
 *
 * @param node - The `RenderNode` to process.
 * @param parentNode - Variable name of the parent DOM node.
 * @param index - The index of the node among its siblings, which names its constant.
 * @param generatorContext - Current render scope context.
 * @param anchor - The name of the anchor variable the instance is rendered before, or `null` to append it.
 * @param separated - Whether the server separates the instance from the text preceding it with `<!---->`, which the
 *   hydration passes over.
 * @param last - Whether the `@render` is the last node of its parent, where a block needs no anchor (see
 *   `isLastRenderedChild`).
 * @returns The generated code.
 * @throws If the template the name refers to creates its content in another namespace.
 */
export async function generateRender(node: RenderNode, parentNode: string, index: string, generatorContext: GeneratorContext, anchor: string | null, separated: boolean, last = false): Promise<GeneratorTransitionFunctionReturnType> {
  const template = getRenderedTemplate(node, generatorContext, generatorContext.namespace);
  const renderKey = getBlockIdentifier('render', parentNode, index);
  const args = new Array<string>();
  let variables: readonly number[] | undefined;
  for (let i = 0; i < node.arguments.length; i++) {
    const argument = resolveExpression(node.arguments[i], generatorContext);
    args.push(argument.expression);
    variables = joinVariables(variables, argument.variables);
  }

  const members = new Array<string>();
  if (template) {
    members.push(`template: ${generatorContext.readIdentifier(template)}`);
    const depth = generatorContext.depthOf(template)!;
    if (depth) {
      members.push(`depth: ${depth}`);
    }
  } else {
    const ref = resolveExpression(node.calleeExpression, generatorContext);
    variables = joinVariables(variables, ref.variables);
    members.push(`ref: ${declareExpression(generatorContext, `${renderKey}$ref`, ref.expression)}`);
  }

  if (args.length) {
    members.push(`args: ${declareExpression(generatorContext, `${renderKey}$args`, `[${args.join(', ')}]`)}`);
  }

  if (template && args.length && node.arguments.every(argument => isPlainExpression(argument, generatorContext))) {
    members.push('plain: true');
  }

  if (template && separated) {
    members.push('separated: true');
  }

  const reads = generatorContext.getReads(variables);
  if (reads) {
    members.push(`reads: ${reads}`);
  }

  if (!template) {
    appendBlockPosition(members, last, allocateBlockSlot(generatorContext, last));
  }

  appendContainer(members, generatorContext);
  const config = generatorContext.declareBinding(`${renderKey}$render`, members, template ? '_runRender' : '_runRenderRef', false)!;
  return { code: [`${template ? '_renderTemplate' : '_renderTemplateRef'}(${parentNode}, context, ${anchor}, ${config});`] };
}
