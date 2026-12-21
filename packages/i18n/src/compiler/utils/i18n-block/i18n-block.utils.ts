import type { ExtensionNode, ExtensionParameter } from '@xaendar/compiler/extension';
import { PLURAL_CATEGORIES } from '../../constants/plural-categories.constant';
import type { I18nBlockData } from '../../types/i18n-block-data.type';
import type { I18nMarker } from '../../types/i18n-marker.type';
import type { OrderedBranch } from '../../types/ordered-branch.type';

/**
 * An integer or a decimal number written in the template, with no sign, exponent or prefix: the value of the `@case` of a
 * `@plural`.
 */
const NUMBER = /^\d+(?:\.\d+)?$/;

/**
 * Reads the text a parameter writes as a string literal, between single or double quotes.
 *
 * @param parameter - The parameter of a block or of one of its branches.
 * @returns The text, `undefined` when the parameter is anything else (a template literal and a concatenation included).
 */
export function readStringLiteral({ text, expression }: ExtensionParameter): string | undefined {
  // A string literal is the only node starting with a quote that holds its text
  const value = (expression as { text?: unknown }).text;
  return (text[0] === '\'' || text[0] === '"') && typeof value === 'string' ? value : undefined;
}

/**
 * Reads the number a parameter writes as an integer or a decimal literal.
 *
 * @param parameter - The parameter of a branch.
 * @returns The number, `undefined` when the parameter is anything else (a sign, an exponent, an expression).
 */
export function readNumberLiteral({ text }: ExtensionParameter): number | undefined {
  return NUMBER.test(text) ? Number(text) : undefined;
}

/**
 * Reads the i18n value of a `@plural` or a `@select`, its second parameter.
 *
 * @param node - The node of the block.
 * @returns The marker, `undefined` when the block writes no second parameter.
 */
export function getBlockMarker(node: ExtensionNode): I18nMarker | undefined {
  return (node.data as I18nBlockData).marker;
}

/**
 * Lists the branches of a `@plural` or a `@select` in the canonical order the message of the catalogs and the generated
 * code write them, whatever the order they are written in: the cases, in the order they are written, then the plural
 * categories (`zero`, `one`, `two`, `few`, `many`), then `other`. The node was parsed, so its cases hold valid values.
 *
 * @example
 * orderBranches(parsedPlural).map(({ selector }) => selector); // ['=0', 'one', 'other']
 *
 * @param node - The node of the block.
 * @returns The branches, with what selects each in the message.
 */
export function orderBranches(node: ExtensionNode): OrderedBranch[] {
  const ordered = new Array<OrderedBranch>();
  const named = new Map<string, OrderedBranch>();
  for (let i = 0; i < node.branches.length; i++) {
    const branch = node.branches[i];
    if (branch.kind !== 'case') {
      named.set(branch.kind, { branch, selector: branch.kind });
    } else if (node.kind === 'plural') {
      const value = readNumberLiteral(branch.parameters[0])!;
      ordered.push({ branch, selector: `=${value}`, value });
    } else {
      const value = readStringLiteral(branch.parameters[0])!;
      ordered.push({ branch, selector: value, value });
    }
  }

  for (const kind of [...PLURAL_CATEGORIES, 'other']) {
    const entry = named.get(kind);
    if (entry) {
      ordered.push(entry);
    }
  }

  return ordered;
}
