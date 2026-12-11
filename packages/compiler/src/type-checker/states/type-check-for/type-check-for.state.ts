import { ForImplicitVariables } from '../../../parser/types/nodes/for-implicit-variables.type';
import { ForNode } from '../../../parser/types/nodes/for-node.type';
import { FOR_IMPLICIT_VARIABLES } from '../../../parser/utils/for-variables/for-variables.utils';
import type { Span } from '../../../types/span.type';
import { TypeCheckContext } from '../../models/context/context';
import type { Line } from '../../types/line.type';
import { ProcessNode } from '../../types/type-checker-process-node.type';
import { indentLines, line, mapped, plain } from '../../utils/line-builder/line-builder.utils';
import { mappedExpression } from '../../utils/mapped-expression/mapped-expression.utils';
import { typeCheckScope } from '../../utils/scope/scope.utils';

/**
 * Generic arrow function the iterable of every `@for` is passed to: it accepts a number or any iterable but a string,
 * the values `_forItems` iterates at runtime, so any other value (a string, `null`, an object) is reported on the
 * iterable itself, and it types a number `n` as the `number[]` it is turned into at runtime (`0, 1, ..., n - 1`),
 * leaving an iterable untouched: `for...of` types the item of an array, of a `Set`, of a generator, and the entries of a
 * `Map`, `[key, value]`. The return type being distributive, a `number | Item[]` iterable gives items typed
 * `number | Item`.
 *
 * N.B.: the test refusing a string reads the whole type (`[Extract<T, string>] extends [never]`) rather than
 * distributing over it: distributed, a `string | string[]` iterable gave `never | unknown`, that is `unknown`, and the
 * string `_forItems` throws for at runtime went through. `0 extends 1 & T` is true of `any` alone, which stays
 * accepted as it is by every other check.
 */
const FOR_ITERABLE = '(<T extends number | globalThis.Iterable<unknown>>(iterable: T & (0 extends 1 & T ? unknown : [globalThis.Extract<T, string>] extends [never] ? unknown : never)): T extends number ? number[] : T => iterable as never)';

/**
 * Name of the variable of the `for...of` loop holding each value of the iterable: the item alias is declared
 * in the body with its type, like the implicit variables. It starts with `$`, as the implicit
 * variables do, so that it cannot clash with an alias.
 */
const FOR_VALUE = '$$item';

/**
 * Type-checks an `@for` block using a real `for...of` loop.
 *
 * This replaces the previous "synthetic function with a `typeof array`
 * parameter" trick, which mistyped the loop variable as the *whole array*
 * rather than a single element. A real `for (const item of array)` lets
 * TypeScript infer `item`'s type correctly as the array's element type —
 * exactly like it would for a loop written by hand — with no synthetic
 * function boundary needed. The iterable goes through {@link FOR_ITERABLE}
 * so that a numeric iterable is accepted too. The item alias and the implicit
 * variables are declared in the body as the values they are at runtime: the
 * item has the type of the loop variable. The content of the `@empty`, if any,
 * is checked in a block of its own after the loop, in the enclosing scope.
 *
 * @param node - The `ForNode` to type-check.
 * @param processNode - Callback emitting the lines of each child node.
 * @param context - The enclosing type-check scope.
 * @returns The lines of the `for...of` loop.
 */
export function typeCheckFor(node: ForNode, processNode: ProcessNode, context: TypeCheckContext): Line[] {
  const forContext = new TypeCheckContext(context);
  if (node.itemAlias) {
    forContext.addUnresolvableIdentifier(node.itemAlias, 'variable');
  }

  for (let i = 0; i < FOR_IMPLICIT_VARIABLES.length; i++) {
    forContext.addUnresolvableIdentifier(resolveImplicit(node, FOR_IMPLICIT_VARIABLES[i]), 'variable');
  }

  const lines = new Array<Line>();

  // The iterable, the track expression and the identifiers they read are mapped finely onto the template
  lines.push(line(`for (const ${FOR_VALUE} of ${FOR_ITERABLE}(`, mappedExpression(node.iterableExpression, context, node.span), ')) {'));

  const body = new Array<Line>();
  if (node.itemAlias) {
    body.push(declareVariable(node.itemAlias, node.itemAliasSpan, `typeof ${FOR_VALUE}`));
  }

  // $index and $count are numbers, the other implicit variables booleans
  for (let i = 0; i < FOR_IMPLICIT_VARIABLES.length; i++) {
    const variable = FOR_IMPLICIT_VARIABLES[i];
    body.push(declareVariable(resolveImplicit(node, variable), node.implicitAliasSpans.get(variable), variable === '$index' || variable === '$count' ? 'number' : 'boolean'));
  }

  // The body is a scope of its own: the element refs it declares follow the ones of the loop
  const { declarations, lines: content } = typeCheckScope(node.children, forContext, processNode);
  body.push(
    ...declarations,
    line(mappedExpression(node.trackExpression, forContext, node.span, ';')),
    ...content
  );

  lines.push(...indentLines(body));
  lines.push(plain('}'));

  // The content of the @empty is a scope of its own, after the loop: it reads none of its variables
  if (node.empty) {
    const empty = typeCheckScope(node.empty.children, new TypeCheckContext(context), processNode);
    lines.push(plain('{'), ...indentLines(empty.declarations.concat(empty.lines)), plain('}'));
  }

  return lines;
}

/**
 * Declares a variable of the loop, mapping its name onto the span of the template declaring it, if any: the alias
 * of the item or of an implicit variable, so that the definition of a variable read in the loop leads to the template.
 *
 * @param name - The name of the variable.
 * @param span - The span of the template declaring the name, `undefined` for an implicit variable without alias.
 * @param type - The type of the variable.
 * @returns The line declaring the variable.
 */
function declareVariable(name: string, span: Span | undefined, type: string): Line {
  return span ? line('let ', mapped(name, span), `!: ${type};`) : plain(`let ${name}!: ${type};`);
}

/**
 * Resolves the name that should be used in generated code for a given
 * implicit variable.
 *
 * If the template declared an explicit alias for the variable
 * (e.g. `; $index = i`) that alias is returned. Otherwise the default
 * implicit variable name (e.g. `$index`) is used.
 *
 * @param node - The `ForNode` whose implicit alias map is consulted.
 * @param implicit - The implicit variable to look up (e.g. `'$index'`).
 * @returns The alias string if one was declared, otherwise `implicit` itself.
 */
function resolveImplicit(node: ForNode, implicit: ForImplicitVariables): string {
  return node.implicitAliases.get(implicit) ?? implicit;
}