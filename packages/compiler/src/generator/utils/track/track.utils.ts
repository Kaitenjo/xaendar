import type { ForImplicitVariables } from '../../../parser/types/nodes/for-implicit-variables.type';
import type { ForNode } from '../../../parser/types/nodes/for-node.type';
import { FOR_IMPLICIT_VARIABLES } from '../../../parser/utils/for-variables/for-variables.utils';
import { GeneratorContext } from '../../context/context';
import type { ResolveExpressionOptions } from '../../types/resolve-expresion-options.type';
import type { ResolvedTrack } from '../../types/resolved-track.type';
import { resolveExpression } from '../generator/generator.utils';

/**
 * The parameter of the function of the track the context of the `@for` is passed to, which the variables of the
 * enclosing scopes are read through (`_read(context, depth, slot)`).
 */
const CONTEXT_PARAMETER = 'context';

/**
 * Resolves the track expression of a `@for` into the function both generators write (`for0$track`): a function of the
 * module, outside of the context of the rows, whose parameters are the context of the `@for`, then the item and the
 * implicit variables (see `FOR_IMPLICIT_VARIABLES`), read as written, while the members of the component, the imports
 * and the variables of the enclosing scopes are resolved like in any other expression of the scope of the `@for`.
 *
 * No two parameters share a name, which a module would not parse: an item or an alias named `context` is read through
 * the parameter `__context`, the context keeping its own, and the item without alias, which the expression cannot
 * read, takes a name of underscores no alias has (`_`, `__` when an alias is `_`: an alias never starts with `__`).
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
    if (name === CONTEXT_PARAMETER) {
      parameters[i] = `__${name}`;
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

  const track = resolveExpression(node.trackExpression, trackContext, options);
  return Object.assign(track, { parameters: `${CONTEXT_PARAMETER}, ${parameters.join(', ')}` });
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
