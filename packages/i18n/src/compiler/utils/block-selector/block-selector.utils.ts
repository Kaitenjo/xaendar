import { resolveExpression, toStringLiteral, type ExtensionNode, type GeneratorContext } from '@xaendar/compiler/extension';
import type { I18nBlockData } from '../../types/i18n-block-data.type';
import type { OrderedBranch } from '../../types/ordered-branch.type';

/**
 * Declares the function of the module that selects the branch of a `@plural` or a `@select`, which the client gives the
 * block as its expression and the server calls: it evaluates the selector once and returns the position of the branch
 * among the ones in canonical order (see `orderBranches`), `-1` for `null` and `undefined`, which render nothing.
 *
 * A `@plural` compares the value with each `@case` (strictly, as a `@switch` does), then reads its category with
 * `pluralCategory` of `@xaendar/i18n`, which reads the `locale` signal, so that the block follows the locale, and selects
 * the branch of the category when the block writes it, the `@other` otherwise. The category is read only when the block
 * has a branch for one. A block compiled for a locale (`I18nBlockData.locale`) gives `pluralCategory` that locale, and
 * follows the signal no more. A `@select` compares the value with each key, and falls back on the `@other`.
 *
 * @example
 * // @plural (count()) { @case (0) { … } @one { … } @other { … } }
 * function div0__plural0$selector(context) {
 *   const __value = this.count();
 *   if (__value == null) { return -1; }
 *   if (__value === 0) { return 0; }
 *   switch (_pluralCategory(__value)) {
 *     case 'one': return 1;
 *   }
 *   return 2;
 * }
 *
 * @param node - The node of the block.
 * @param branches - Its branches in canonical order.
 * @param name - The name of the function, derived from the one of the block.
 * @param generatorContext - The generator context of the scope of the block.
 * @param options - The options the expression is resolved with (`browserGlobals` on the server).
 * @returns The name the function is declared with, and the variables of the template the expression reads.
 */
export function declareBlockSelector(node: ExtensionNode, branches: readonly OrderedBranch[], name: string, generatorContext: GeneratorContext, options?: Parameters<typeof resolveExpression>[2]): { name: string; variables: readonly number[] | undefined } {
  const { expression, variables } = resolveExpression(node.parameters[0].expression, generatorContext, options);
  const body = [`const __value = ${expression};`, 'if (__value == null) {', '  return -1;', '}'];
  const categories = new Array<string>();
  let other = -1;
  for (let i = 0; i < branches.length; i++) {
    const { selector, value } = branches[i];
    if (value !== undefined) {
      body.push(`if (__value === ${typeof value === 'number' ? String(value) : toStringLiteral(value)}) {`, `  return ${i};`, '}');
    } else if (selector === 'other') {
      other = i;
    } else {
      categories.push(`  case ${toStringLiteral(selector)}:`, `    return ${i};`);
    }
  }

  if (categories.length) {
    // A block compiled for a locale (see `I18nBlockData.locale`) names it, and reads no signal to know it
    const { locale } = node.data as I18nBlockData;
    body.push(`switch (_pluralCategory(__value${locale === undefined ? '' : `, { locale: ${toStringLiteral(locale)} }`})) {`, ...categories, '}');
  }

  body.push(`return ${other};`);
  return { name: generatorContext.declareFunction(name, 'context', body), variables };
}
