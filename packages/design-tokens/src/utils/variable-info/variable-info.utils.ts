import { basename } from 'node:path';
import type { DesignToken } from '../../types/design-token.type';
import type { FileVariables } from '../../types/file-variables.type';
import type { NamedVariable } from '../../types/named-variable.type';
import type { ProjectVariables } from '../../types/project-variables.type';
import type { Span } from '../../types/span.type';
import { readStylesheetVariables } from '../stylesheet-variables/stylesheet-variables.utils';
import { getThemeCondition } from '../theme-condition/theme-condition.utils';

/**
 * The beginning of a custom property where a name is expected: after `var(`, or after the `style.` of a template.
 */
const WRITTEN_NAME = /(?:\bvar\(\s*|(?<=\s)style[.:])(-[\w\-\u0080-\uffff]*)?$/;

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

  const values = located.map(({ rules, value, path }) => `/* ${[basename(path), ...rules].join(' · ').replaceAll('*/', '* /')} */\n${name}: ${value};`);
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
 * Lists the design tokens a stylesheet declares, in its order, each once.
 *
 * @param css - The stylesheet.
 * @returns The tokens.
 */
export function listDesignTokens(css: string): DesignToken[] {
  const tokens = new Map<string, DesignToken & { readonly theme: boolean }>();
  for (const { name, value, description, rules } of readStylesheetVariables(css, 'tokens.css').declarations) {
    const theme = getThemeCondition(rules) !== undefined;
    const known = tokens.get(name);
    if (!known || (known.theme && !theme)) {
      tokens.set(name, { name, value, theme, description: description ?? known?.description });
    }
  }

  return Array.from(tokens.values(), ({ name, value, description }) => ({ name, value, ...(description && { description }) }));
}
