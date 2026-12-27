import { basename } from 'node:path';
import type { CssVariableDeclaration } from '../../types/css-variable-declaration.type';
import type { DesignToken } from '../../types/design-token.type';
import type { FileVariables } from '../../types/file-variables.type';
import type { NamedVariable } from '../../types/named-variable.type';
import type { ProjectVariables } from '../../types/project-variables.type';
import type { Span } from '../../types/span.type';
import { readStylesheetVariables } from '../stylesheet-variables/stylesheet-variables.utils';
import { getThemeCondition, shortenRule } from '../theme-condition/theme-condition.utils';

/**
 * The beginning of a custom property where a name is expected: after `var(`, or after the `style.` of a template.
 */
const WRITTEN_NAME = /(?:\bvar\(\s*|(?<=\s)style[.:])(-[\w\-\u0080-\uffff]*)?$/;

/**
 * An at-rule whose declarations hold in the page whatever its theme is: a layer, or the screen.
 */
const PAGE_RULE = /^@(?:layer|theme|media (?:screen|all))\b/i;

/**
 * An at-rule putting its declarations in a layer, as the `@theme` of Tailwind does.
 */
const LAYER = /^@(?:layer|theme)\b/i;

/**
 * An at-rule whose declaration is the initial value of a custom property.
 */
const PROPERTY = /^@property\b/i;

/**
 * An at-rule holding the steps of an animation.
 */
const KEYFRAMES = /^@(?:-\w+-)?keyframes\b/i;

/**
 * Finds the custom property written at an offset of a file: one it declares, gives a value to, or reads.
 *
 * @param file - The custom properties of the file.
 * @param offset - The offset.
 * @returns The custom property, `undefined` when there is none.
 */
export function findVariableAt({ declarations, named, uses }: FileVariables, offset: number): NamedVariable | undefined {
  return [...declarations, ...named, ...uses].find(({ span }) => span.start <= offset && offset <= span.end);
}

/**
 * Describes a custom property for the editor, in Markdown: its values, each with the rules giving it and its stylesheet, and
 * what its comments say.
 *
 * @param name - The name.
 * @param variables - The custom properties of the project.
 * @returns The description, `undefined` when no stylesheet declares it.
 */
export function describeVariable(name: string, { declarations }: ProjectVariables): string | undefined {
  const located = declarations.get(name);
  if (!located) {
    return undefined;
  }

  const values = located.map(({ rules, value, path }) => `/* ${[basename(path), ...rules.map(shortenRule)].join(' · ').replaceAll('*/', '* /')} */\n${name}: ${value};`);
  const descriptions = new Set(located.flatMap(({ description }) => description ?? []));
  return [`\`\`\`css\n${values.join('\n')}\n\`\`\``, ...descriptions].join('\n\n');
}

/**
 * Finds the custom property being written at an offset of a text, where one is read (`var(--ac|`) or given a value to in a
 * template (`style.--ac|`).
 *
 * @param text - The text.
 * @param offset - The offset.
 * @returns The span of what is written so far, empty when the name is still to be written, `undefined` elsewhere.
 */
export function findWrittenName(text: string, offset: number): Span | undefined {
  // A name is never far from what comes before it
  const match = WRITTEN_NAME.exec(text.slice(Math.max(0, offset - 200), offset));
  return match ? { start: offset - (match[1]?.length ?? 0), end: offset + /^[\w\-\u0080-\uffff]*/.exec(text.slice(offset))![0].length } : undefined;
}

/**
 * Finds the declaration giving a custom property the value of the page, as the cascade does: the last one always holding, the
 * ones out of a `@layer` before the others, then the initial value `@property` gives. When there is none, as for a token only
 * themes declare, the first one.
 *
 * @param declarations - The declarations of the custom property, in the order the page reads them, at least one.
 * @returns The declaration.
 */
export function findPageDeclaration<T extends CssVariableDeclaration>(declarations: readonly T[]): T {
  let found = declarations[0];
  let foundPrecedence = getPrecedence(found.rules);
  for (const declaration of declarations) {
    const precedence = getPrecedence(declaration.rules);
    if (precedence && precedence >= foundPrecedence) {
      found = declaration;
      foundPrecedence = precedence;
    }
  }

  return found;
}

/**
 * Lists the design tokens a stylesheet declares, in its order, each once. A custom property only an animation changes is none.
 *
 * @param css - The stylesheet.
 * @returns The tokens.
 */
export function listDesignTokens(css: string): DesignToken[] {
  const tokens = new Map<string, CssVariableDeclaration[]>();
  for (const declaration of readStylesheetVariables(css, 'tokens.css').declarations) {
    const others = tokens.get(declaration.name);
    if (others) {
      others.push(declaration);
    } else if (!declaration.rules.some(rule => KEYFRAMES.test(rule))) {
      tokens.set(declaration.name, [declaration]);
    }
  }

  return Array.from(tokens, ([name, declarations]) => {
    const { value, description = declarations.find(other => other.description)?.description } = findPageDeclaration(declarations);
    return { name, value, ...(description && { description }) };
  });
}

/**
 * Tells how much a declaration counts for the value of the page.
 *
 * @param rules - The rules holding it, from the outermost.
 * @returns 0 when it does not always hold, or it is not known whether it does (a theme, `@keyframes`, a mixin, Stylus, whose
 *   declarations have no rules), 1 for an initial value, 2 in a layer, 3 out of any.
 */
function getPrecedence(rules: readonly string[]): number {
  if (PROPERTY.test(rules.at(-1) ?? '')) {
    return 1;
  }

  if (!rules.length || getThemeCondition(rules) !== undefined || rules.some(rule => rule.startsWith('@') && !PAGE_RULE.test(rule))) {
    return 0;
  }

  return rules.some(rule => LAYER.test(rule)) ? 2 : 3;
}
