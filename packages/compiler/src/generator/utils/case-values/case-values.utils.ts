import type { CompilerContext } from '../../../models/compiler-context/compiler-context.model';
import { validateExpression } from '../../../parser/utils/expression-validator/expression-validator';
import type { Span } from '../../../types/span.type';
import type { ResolveExpressionOptions } from '../../types/resolve-expresion-options.type';
import type { ResolvedCaseValues } from '../../types/resolved-case-values.type';
import { isConstantExpression, joinVariables, resolveExpression } from '../generator/generator.utils';

/**
 * Resolves the values of a `@case` (see `readCaseValues` of the parser) for the generated code of both generators, as
 * any other expression of the scope of the `@switch`: a member is read on the component, an import by the name the
 * module imports it with, a variable of the template from its scope. The values of a `@case` of literals are a constant
 * of the module, their TypeScript (`!`) and their comments dropped like those of any expression.
 *
 * @param values - The values, as the template writes them.
 * @param spans - Their spans in the template.
 * @param generatorContext - The context of the scope of the `@switch`.
 * @param options - The options of the resolution, the ones of the server for its generator.
 * @returns The array literal of the values, whether it is constant, and the variables it reads.
 */
export function resolveCaseValues(values: readonly string[], spans: readonly Span[], generatorContext: CompilerContext, options?: ResolveExpressionOptions): ResolvedCaseValues {
  const resolved = new Array<string>(values.length);
  let constant = true;
  let variables: readonly number[] | undefined;
  for (let i = 0; i < values.length; i++) {
    const { node } = validateExpression(values[i], spans[i].start);
    // A literal is resolved too: written as is, its `!` or a comment after it (`'a'! // done`) would be in the code
    const expression = resolveExpression(node, generatorContext, options);
    resolved[i] = expression.expression;
    if (!isConstantExpression(node)) {
      variables = joinVariables(variables, expression.variables);
      constant = false;
    }
  }

  return { values: `[${resolved.join(', ')}]`, constant, variables };
}
