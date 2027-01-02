import { type ElementAccessExpression, type Expression, isElementAccessExpression, isIdentifier, isNonNullExpression, isNumericLiteral, isParenthesizedExpression, isPropertyAccessExpression, isStringLiteral, type PropertyAccessExpression } from 'typescript';
import type { ASTNode } from '../../../parser/types/ast.type';
import type { AwaitNode } from '../../../parser/types/nodes/await-node.type';
import { resolveExpression, ROOT_NODE } from '../../../generator/utils/generator/generator.utils';
import { TypeCheckContext } from '../../models/context/context';
import type { Line } from '../../types/line.type';
import { ProcessNode } from '../../types/type-checker-process-node.type';
import { indentLines, line, mapped, parenthesized, plain } from '../../utils/line-builder/line-builder.utils';
import { mappedExpression } from '../../utils/mapped-expression/mapped-expression.utils';
import { typeCheckScope } from '../../utils/scope/scope.utils';

/**
 * The shape of a resource, which every expression an `@await` lists satisfies: the compiler does not depend on
 * `@xaendar/core`, so the shape stands for its `ReadonlyResource`, reading what the runtime reads (`any` passes).
 */
const AWAIT_RESOURCE = '{ (): unknown; status(): string; error(): unknown; hasValue(): boolean }';

/**
 * Type-checks an `@await` block: each resource, between parentheses (an operand of `?:`, `||` or `??` would take the
 * check alone), satisfies the shape of a resource (see {@link AWAIT_RESOURCE}), mapped onto the template. The content
 * reads each resource listed by a name through a constant holding its value without `undefined` (see
 * `addNarrowedSignal`), which TypeScript keeps narrowed in the templates the content declares too, and is the branch of
 * an `if` calling `hasValue()` on every resource listed by a reference (a name, a member), so that TypeScript narrows
 * the ones reached through a member as it narrows a resource of the code (not in the templates of the content, closures
 * for TypeScript); the `@loading` is a scope of its own, and the `@error` the `catch` of a TypeScript `try`, its error
 * typed as the binding of a `catch` is, `unknown` with `strict`, its name mapped onto the template.
 *
 * The constants and the condition are written on one line each, not mapped, their errors silenced: the lines checking
 * the shapes report the errors of each resource.
 *
 * @example
 * // @await (user, store.posts) { { user().name } } @error (error) { … }
 * (root.user) satisfies { (): unknown; … };
 * (root.store.posts) satisfies { (): unknown; … };
 * // @ts-ignore
 * const __await12_user = root.user.hasValue() ? root.user() : undefined as never;
 * // @ts-ignore
 * if (root.user.hasValue() && root.store.posts.hasValue()) {
 *   (root.user(), __await12_user).name;
 * }
 * try { }
 * catch (error) {
 *   …
 * }
 *
 * @param node - The await node.
 * @param processNode - Type-checks a node of a block.
 * @param context - The scope the block is in.
 * @returns The generated type-check lines.
 */
export function typeCheckAwait(node: AwaitNode, processNode: ProcessNode, context: TypeCheckContext): Line[] {
  const { resources, resourceSpans, loading, error } = node;
  const lines = new Array<Line>();
  const contentContext = new TypeCheckContext(context);
  const conditions = new Array<string>();
  for (let i = 0; i < resources.length; i++) {
    // TypeScript reports a value of another shape on the type: mapped onto the resource too
    lines.push(line(parenthesized(mappedExpression(resources[i], context, resourceSpans[i])), ' ', mapped(`satisfies ${AWAIT_RESOURCE}`, resourceSpans[i]), ';'));
    const reference = writeReference(resources[i], context);
    if (reference) {
      conditions.push(`${reference}.hasValue()`);
    }
  }

  const named = new Set<string>();
  for (let i = 0; i < resources.length; i++) {
    const resource = unwrapParentheses(resources[i]);
    if (isIdentifier(resource) && !named.has(resource.text)) {
      named.add(resource.text);
      const reference = writeReference(resource, context)!;
      const value = `__await${node.span.start}_${resource.text}`;
      lines.push(plain('// @ts-ignore'), plain(`const ${value} = ${reference}.hasValue() ? ${reference}() : undefined as never;`));
      contentContext.addNarrowedSignal(resource.text, { value, reads: 0, lines: [] });
    }
  }

  const content = typeCheckBlock(node.children, contentContext, processNode);
  lines.push(...conditions.length ? [plain('// @ts-ignore'), plain(`if (${conditions.join(' && ')}) {`)] : [plain('{')], ...content, plain('}'));
  if (loading) {
    lines.push(plain('{'), ...typeCheckBlock(loading.children, new TypeCheckContext(context), processNode), plain('}'));
  }

  if (error) {
    const { name, nameSpan, children } = error;
    const errorContext = new TypeCheckContext(context);
    if (name) {
      errorContext.addUnresolvableIdentifier(name, 'value');
    }

    lines.push(
      plain('try { }'),
      name ? line('catch (', mapped(name, nameSpan!), ') {') : plain('catch {'),
      ...typeCheckBlock(children, errorContext, processNode),
      plain('}')
    );
  }

  return lines;
}

/**
 * Writes on one line a resource TypeScript can narrow, a reference: a name, the members read on it, with `?.`, `!`
 * and keys written as literals, whatever line breaks and comments the template puts between them.
 *
 * @param expression - The resource.
 * @param context - The scope the block is in.
 * @returns The reference, `undefined` for an expression of another kind, which TypeScript does not narrow.
 */
function writeReference(expression: Expression, context: TypeCheckContext): string | undefined {
  const node = unwrapParentheses(expression);
  if (isIdentifier(node)) {
    return resolveExpression(node, context, { resolver: ROOT_NODE }).expression;
  }

  if (isNonNullExpression(node)) {
    const target = writeReference(node.expression, context);
    return target && `${target}!`;
  }

  const target = isPropertyAccessExpression(node) || isElementAccessExpression(node) ? writeReference(node.expression, context) : undefined;
  if (!target) {
    return undefined;
  }

  const access = (node as PropertyAccessExpression | ElementAccessExpression).questionDotToken ? '?.' : '';
  if (isPropertyAccessExpression(node)) {
    return `${target}${access || '.'}${node.name.text}`;
  }

  const key = (node as ElementAccessExpression).argumentExpression;
  return isStringLiteral(key) ? `${target}${access}[${JSON.stringify(key.text)}]` : isNumericLiteral(key) ? `${target}${access}[${key.text}]` : undefined;
}

/**
 * Type-checks the content of a part of an `@await`, a scope of its own.
 *
 * @param children - The content.
 * @param context - The scope of the part.
 * @param processNode - Type-checks a node of the part.
 * @returns The generated type-check lines, indented.
 */
function typeCheckBlock(children: readonly ASTNode[], context: TypeCheckContext, processNode: ProcessNode): Line[] {
  const scope = typeCheckScope(children, context, processNode);
  return indentLines(scope.declarations.concat(scope.lines));
}

/**
 * Returns the expression parentheses hold, however many: TypeScript narrows a reference through them.
 *
 * @param expression - The expression.
 * @returns The expression without its parentheses.
 */
function unwrapParentheses(expression: Expression): Expression {
  return isParenthesizedExpression(expression) ? unwrapParentheses(expression.expression) : expression;
}
