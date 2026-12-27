import type { DesignTokenWarning } from '../../types/design-token-warning.type';
import type { FileVariables } from '../../types/file-variables.type';
import type { ProjectVariables } from '../../types/project-variables.type';
import { createClosestSearch, createMisspellingSearch } from '../similar-names/similar-names.utils';
import { getThemeCondition, shortenRule } from '../theme-condition/theme-condition.utils';

/**
 * Tells whether a custom property has a value somewhere in a project: a stylesheet declares or registers it, a template or a
 * script names it, or a name made by an interpolation can be it.
 *
 * @param name - The name.
 * @param variables - The custom properties of the project.
 * @returns `true` when it has.
 */
export function isDeclared(name: string, { declarations, registered, named, prefixes }: ProjectVariables): boolean {
  return declarations.has(name) || registered.has(name) || named.has(name) || startsWithAny(name, prefixes);
}

/**
 * Tells whether a name starts with one of some beginnings, by halves: the only one it can start with is the last one that does
 * not come after it.
 *
 * @param name - The name.
 * @param prefixes - The beginnings, sorted, none starting with another.
 * @returns `true` when it does.
 */
function startsWithAny(name: string, prefixes: readonly string[]): boolean {
  let low = 0;
  let high = prefixes.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (prefixes[middle] <= name) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }

  return low > 0 && name.startsWith(prefixes[low - 1]);
}

/**
 * Finds the custom properties of a file which most likely do not do what it means:
 *
 * - one read without another value, which nothing declares;
 * - one read with another value, which nothing declares and is a token written wrong: the other value always wins;
 * - one a template or a script gives a value to, which nothing reads and is a token written wrong;
 * - a token only a theme declares, read without another value: out of that theme it has none;
 * - a color registered with `@property` whose value is a `light-dark()`: it is computed where it is declared, so a part of the
 *   page with a `color-scheme` of its own keeps the color of the page.
 *
 * @param file - The custom properties of the file.
 * @param path - Its path.
 * @param variables - The custom properties of the project.
 * @returns The warnings, in the order of the file.
 */
export function getFileWarnings(file: FileVariables, path: string, variables: ProjectVariables): DesignTokenWarning[] {
  const { tokens, declarations, registered, named, read, required } = variables;
  const warnings = new Array<DesignTokenWarning>();
  const findMisspelled = createMisspellingSearch(tokens.keys());
  const findClosestToken = createClosestSearch(tokens.keys());
  const findClosest = createClosestSearch(declarations.keys());
  for (const { name, span, fallback } of file.uses) {
    if (isDeclared(name, variables)) {
      continue;
    }

    const suggestion = findMisspelled(name) ?? (fallback ? undefined : findClosestToken(name) ?? findClosest(name));
    if (!fallback) {
      warnings.push({ span, message: `Nothing declares ${name}, and var() gives no other value: the declaration reading it has no effect.${suggestion ? ` Did you mean ${suggestion}?` : ''}`, suggestion });
    } else if (suggestion) {
      warnings.push({ span, message: `Nothing declares ${name}: var() always gives its other value. Did you mean ${suggestion}?`, suggestion });
    }
  }

  for (const { name, span } of file.named) {
    const suggestion = declarations.has(name) || registered.has(name) || read.has(name) ? undefined : findMisspelled(name);
    if (suggestion) {
      warnings.push({ span, message: `Nothing reads ${name}: the value given to it has no effect. Did you mean ${suggestion}?`, suggestion });
    }
  }

  const checked = new Set<string>();
  let themes: ReadonlySet<string | undefined> | undefined;
  for (const { name, span, value, rules } of file.declarations) {
    const located = checked.has(name) ? undefined : tokens.get(name);
    checked.add(name);
    if (located?.some(declaration => declaration.path === path) && required.has(name) && !named.has(name) && !registered.has(name) && declarations.get(name)!.length === located.length) {
      const [condition, ...others] = new Set(located.map(declaration => getThemeCondition(declaration.rules)));
      // A selector declaring names of its own (`.card { --card-gap: 4px }`) is no theme
      if (condition !== undefined && !others.length && (themes ??= findThemes(tokens, registered)).has(condition)) {
        warnings.push({ span, message: `${name} has a value only under ${rules.map(shortenRule).join(' ')}: elsewhere the declarations reading it have no effect. Declare it in :root too.` });
      }
    }

    if (registered.get(name)?.syntax.includes('<color>') && /\blight-dark\(/i.test(value)) {
      warnings.push({ span, message: `${name} is registered as a color with @property: its light-dark() is chosen where it is declared, so a part of the page with another color-scheme keeps the color of the page. Remove the @property, or declare the two colors in the rules of each theme.` });
    }
  }

  return warnings.sort((a, b) => a.span.start - b.span.start);
}

/**
 * Finds the themes of the design tokens: the conditions giving another value to tokens declared elsewhere too, but the ones
 * registered not to inherit, whose value is only for the elements a rule selects.
 *
 * @param tokens - The design tokens.
 * @param registered - The custom properties registered with `@property`.
 * @returns The conditions, with `undefined` for the page without a theme.
 */
function findThemes(tokens: ProjectVariables['tokens'], registered: ProjectVariables['registered']): Set<string | undefined> {
  const themes = new Set<string | undefined>();
  for (const [name, declarations] of tokens) {
    const conditions = new Set(registered.get(name)?.inherits === false ? [] : declarations.map(({ rules }) => getThemeCondition(rules)));
    if (conditions.size > 1) {
      conditions.forEach(condition => themes.add(condition));
    }
  }

  return themes;
}
