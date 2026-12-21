import type { ForImplicitVariables } from '../../../parser/types/nodes/for-implicit-variables.type';
import type { ForNode } from '../../../parser/types/nodes/for-node.type';
import { FOR_IMPLICIT_VARIABLES } from '../../../parser/utils/for-variables/for-variables.utils';
import { GeneratorContext } from '../../context/context';
import type { ResolveExpressionOptions } from '../../types/resolve-expresion-options.type';
import type { ResolvedTrack } from '../../types/resolved-track.type';
import { collectReads } from '../../../utils/expression-reads/expression-reads.utils';
import { resolveExpression } from '../generator/generator.utils';

/**
 * The parameter of the function of the track the context of the `@for` is passed to, which the variables of the
 * enclosing scopes are read through (`_read(context, depth, slot)`).
 */
const CONTEXT_PARAMETER = 'context';

/**
 * The names a resolved expression writes itself, besides the context: the helpers reading a variable and a template
 * (`_read(context, depth, slot)`, `_templateRef(context, depth, template)`).
 */
const EXPRESSION_HELPERS: readonly string[] = ['_read', '_templateRef'];

/**
 * Resolves the track expression of a `@for` into the function both generators write (`for0$track`): a function of the
 * module, outside of the context of the rows, whose parameters are the context of the `@for`, then the item and the
 * implicit variables (see `FOR_IMPLICIT_VARIABLES`), read as written, while the members of the component, the imports
 * and the variables of the enclosing scopes are resolved like in any other expression of the scope of the `@for`.
 *
 * No two parameters share a name, which a module would not parse, and none hides a name the resolved expression writes:
 * an item or an alias named `context`, like a helper reading the variables (`_read`), like the object the globals of
 * the browser are read from (`globalThis` on the server) or like a name of the module an identifier is read through (a
 * template, `template_row_12$template`) is read through the parameter `__context`, `__read`, `__template_row_12$template`…,
 * which no name of the template starts with, and the item without alias, which the expression cannot read, takes a
 * name of underscores no alias has (`_`, `__` when an alias is `_`: an alias never starts with `__`). The parameters
 * after the last one the expression reads are left out (`track row.id` → `(context, row)`), for the size of the bundles.

 *
 * @param node - The `@for` node.
 * @param generatorContext - The context of the scope of the `@for`.
 * @param options - The options of the resolution, the ones of the server for its generator.
 * @returns The body of the function, what it reads, and its parameters.
 */
export function resolveTrack(node: ForNode, generatorContext: GeneratorContext, options?: ResolveExpressionOptions): ResolvedTrack {
  // Called with the scope of the @for, it stands for no scope of the runtime
  const trackContext = new GeneratorContext(generatorContext, undefined, 'declarations');
  const names = FOR_IMPLICIT_VARIABLES.map(variable => resolveImplicit(node, variable));
  if (node.itemAlias) {
    names.unshift(node.itemAlias);
  }

  const parameters = new Array<string>(names.length);
  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    if (name === CONTEXT_PARAMETER || name === options?.browserGlobals || EXPRESSION_HELPERS.includes(name) || generatorContext.writesModuleName(name)) {
      parameters[i] = `__${name.replace(/^_+/, '')}`;
      trackContext.addIdentifier(name, 'value', parameters[i]);
    } else {
      parameters[i] = name;
      trackContext.addUnresolvableIdentifier(name);
    }
  }

  if (!node.itemAlias) {
    let item = '_';
    while (names.includes(item)) {
      item = `_${item}`;
    }

    parameters.unshift(item);
  }

  // The parameters after the last one the expression reads are left out: the item without alias reads nothing
  const reads = new Set(collectReads(node.trackExpression).map(read => read.text));
  const offset = node.itemAlias ? 0 : 1;
  let count = parameters.length;
  while (count > offset && !reads.has(names[count - 1 - offset])) {
    count--;
  }

  if (count === offset) {
    count = 0;
  }

  const track = resolveExpression(node.trackExpression, trackContext, options);
  return Object.assign(track, { parameters: [CONTEXT_PARAMETER].concat(parameters.slice(0, count)).join(', ') });
}

/**
 * Resolves the name of an implicit variable of a `@for`: the alias the template declares for it (`; $index = i`), or
 * its own name.
 *
 * @param node - The `@for` node.
 * @param implicit - The implicit variable.
 * @returns The name of the variable.
 */
export function resolveImplicit(node: ForNode, implicit: ForImplicitVariables): string {
  return node.implicitAliases.get(implicit) ?? implicit;
}
