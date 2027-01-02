import type { Expression, Identifier } from 'typescript';
import type { ResolveExpressionOptions } from '../../../generator/types/resolve-expresion-options.type';
import { isConstantExpression, resolveExpression } from '../../../generator/utils/generator/generator.utils';
import type { InterpolationNode } from '../../../parser/types/nodes/interpolation-node.type';
import { validateExpression } from '../../../parser/utils/expression-validator/expression-validator';
import { getTemplateSpan } from '../../../parser/utils/template-span/template-span.utils';
import type { Span } from '../../../types/span.type';
import type { TypeCheckContext } from '../../models/context/context';
import type { LineMapping } from '../../types/line-mapping.type';
import type { LinePart } from '../../types/line-part.type';
import type { MappedPart } from '../../types/mapped-part.type';
import type { RenderedValue } from '../../types/rendered-value.type';
import { castExpression } from '../cast/cast.utils';
import { mapped, mappedSegments } from '../line-builder/line-builder.utils';

/**
 * The options resolving an expression of the template by default: the members of the component are read through `root`.
 */
export const ROOT_OPTIONS: ResolveExpressionOptions = { resolver: 'root', preserveTypeScript: true };

/**
 * Resolves an expression of the template into a fragment of a type-check line, mapped as a whole onto `span` and,
 * finely, onto the spans of its identifiers and of its pieces copied verbatim (see `resolveExpression`). The signals
 * an enclosing `@if` narrows are read through the constants holding their values (see `narrowSignals`).
 *
 * @param expression - The expression to resolve.
 * @param context - Current type-check scope.
 * @param span - The span of the template the whole fragment is mapped onto.
 * @param suffix - Text following the expression in the fragment, e.g. the `;` closing a statement.
 * @param options - The options of the resolution, reading the members of the component through `root` by default.
 * @returns The mapped fragment.
 */
export function mappedExpression(expression: Expression, context: TypeCheckContext, span: Span, suffix = '', options = ROOT_OPTIONS): MappedPart {
  const segments = new Array<LineMapping>();
  const resolved = resolveMappedExpression(expression, context, options, segments);
  return mappedSegments(`${resolved}${suffix}`, span, segments);
}

/**
 * Resolves the condition of an `@if`, block or conditional binding alike, like {@link mappedExpression}, so that
 * TypeScript reads what it tells of the signals it narrows (see `isCondition` of `ResolveExpressionOptions`).
 *
 * @param condition - The condition.
 * @param context - The scope of the `@if` chain.
 * @param span - The span of the template the whole fragment is mapped onto.
 * @returns The mapped fragment.
 */
export function mappedCondition(condition: Expression, context: TypeCheckContext, span: Span): MappedPart {
  return mappedExpression(condition, context, span, '', { ...ROOT_OPTIONS, isCondition: node => node === condition });
}

/**
 * Resolves the expression of an interpolation like {@link mappedExpression}, mapped as a whole onto the expression and
 * its cast, if any, and casts it to the type of its cast (see `castExpression`). The span of the interpolation ends
 * with its `}` (and the quote of an attribute): what is reported on the whole fragment, as the `satisfies` checking
 * the value of a binding, falls on what the template writes, not on them.
 *
 * @param interpolation - The interpolation.
 * @param context - Current type-check scope.
 * @param suffix - Text following the expression in the fragment, e.g. the `;` closing a statement.
 * @returns The mapped fragment.
 */
export function mappedInterpolation({ expression, cast, span }: InterpolationNode, context: TypeCheckContext, suffix = ''): MappedPart {
  const segments = new Array<LineMapping>();
  const resolved = resolveMappedExpression(expression, context, ROOT_OPTIONS, segments);
  // The expression of a two-way binding is the call of its target, `count()`, only `count` written in the template
  const { start, end } = getTemplateSpan(expression)!;
  const written = { start, end: Math.min(cast?.span.end ?? end, span.end) };
  return mappedSegments(`${cast ? castExpression(expression, resolved, segments, cast) : resolved}${suffix}`, written, segments);
}

/**
 * Resolves an interpolation whose value the template writes (a text, an attribute, the condition of a class) into a
 * statement (see {@link mappedInterpolation}), recorded so that a signal or a function left uncalled is reported.
 *
 * @param interpolation - The interpolation.
 * @param context - Current type-check scope.
 * @param role - How the template uses the value.
 * @returns The mapped statement.
 */
export function mappedRenderedValue(interpolation: InterpolationNode, context: TypeCheckContext, role: RenderedValue['role'] = 'text'): MappedPart {
  context.recordRenderedValue({ start: getTemplateSpan(interpolation.expression)!.start, role });
  return mappedInterpolation(interpolation, context, ';');
}

/**
 * The options resolving an expression so that TypeScript narrows its signals: read through the constants of an enclosing
 * `@if`, `@switch` or `@await`, or through the ones of the expression itself when several of its operands call them.
 *
 * @param context - Current type-check scope.
 * @returns The options.
 */
export function narrowingOptions(context: TypeCheckContext): ResolveExpressionOptions {
  return { ...ROOT_OPTIONS, narrowedSignal: name => context.getNarrowedSignal(name), narrowsRepeatedReads: true };
}

/**
 * Resolves an expression of the template, reading the signals an enclosing `@if` narrows through the constants holding
 * their values, and collects the finer mappings of its parts, recording the calls of the variables of the template it
 * makes (see `TypeCheckContext.recordVariableCall`).
 *
 * @param expression - The expression to resolve.
 * @param context - Current type-check scope.
 * @param options - The options of the resolution.
 * @param segments - Receives the finer mappings of the parts of the expression.
 * @returns The resolved expression.
 */
function resolveMappedExpression(expression: Expression, context: TypeCheckContext, options: ResolveExpressionOptions, segments: LineMapping[]): string {
  return resolveExpression(expression, context, { ...narrowingOptions(context), variableCall: (callee: Identifier) => recordCall(context, callee), ...options }, segments).expression;
}

/**
 * Records the call of a variable of the template, mapped onto the name of the variable.
 *
 * @param context - Current type-check scope.
 * @param callee - The identifier of the variable called.
 */
function recordCall(context: TypeCheckContext, callee: Identifier): void {
  const span = getTemplateSpan(callee);
  if (span) {
    context.recordVariableCall({ name: callee.text, span });
  }
}

/**
 * Resolves a value of a `@case` into a fragment of a type-check line, as the generators resolve it (see
 * `resolveCaseValues`): a literal is written as it is, without the comments around it (a `//` after it would comment
 * out the `:` of its `case`), mapped onto its span; a value reading names is resolved as any other expression (see
 * {@link mappedExpression}).
 *
 * @param value - The value, as the template writes it.
 * @param span - Its span in the template.
 * @param context - Current type-check scope.
 * @returns The mapped fragment.
 */
export function mappedCaseValue(value: string, span: Span, context: TypeCheckContext): LinePart {
  const { node } = validateExpression(value, span.start);
  return isConstantExpression(node) ? mapped(node.getText(), getTemplateSpan(node)!) : mappedExpression(node, context, span);
}
