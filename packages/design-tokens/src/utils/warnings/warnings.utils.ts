import type { DesignTokenWarning } from '../../types/design-token-warning.type';
import type { FileVariables } from '../../types/file-variables.type';
import type { LocatedDeclaration } from '../../types/located-declaration.type';
import type { ProjectVariables } from '../../types/project-variables.type';
import { findClosestName, isMisspelling } from '../similar-names/similar-names.utils';
import { getThemeCondition } from '../theme-condition/theme-condition.utils';

/**
 * Tells whether a custom property has a value somewhere in a project: a stylesheet declares or registers it, a template or a
 * script names it, or a name made by an interpolation can be it.
 *
 * @param name - The name.
 * @param variables - The custom properties of the project.
 * @returns `true` when it has.
 */
export function isDeclared(name: string, { declarations, registered, named, prefixes }: ProjectVariables): boolean {
  return declarations.has(name) || registered.has(name) || named.has(name) || prefixes.some(prefix => name.startsWith(prefix));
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
  const tokenNames = Array.from(tokens.keys());
  for (const { name, span, fallback } of file.uses) {
    if (isDeclared(name, variables)) {
      continue;
    }

    const suggestion = tokenNames.find(token => isMisspelling(name, token)) ?? (fallback ? undefined : findClosestName(name, tokenNames) ?? findClosestName(name, declarations.keys()));
    if (!fallback) {
      warnings.push({ span, message: `Nothing declares ${name}, and var() gives no other value: the declaration reading it has no effect.${suggestion ? ` Did you mean ${suggestion}?` : ''}`, suggestion });
    } else if (suggestion) {
      warnings.push({ span, message: `Nothing declares ${name}: var() always gives its other value. Did you mean ${suggestion}?`, suggestion });
    }
  }

  for (const { name, span } of file.named) {
    const suggestion = declarations.has(name) || registered.has(name) || read.has(name) ? undefined : tokenNames.find(token => isMisspelling(name, token));
    if (suggestion) {
      warnings.push({ span, message: `Nothing reads ${name}: the value given to it has no effect. Did you mean ${suggestion}?`, suggestion });
    }
  }

  const themed = new Set<string>();
  for (const { name, span, value, rules } of file.declarations) {
    const located = tokens.get(name);
    if (located?.some(declaration => declaration.path === path) && !themed.has(name) && required.has(name) && !named.has(name) && !registered.has(name) && declarations.get(name)!.length === located.length && isThemeOnly(name, tokens)) {
      themed.add(name);
      warnings.push({ span, message: `${name} has a value only under ${rules.join(' ')}: elsewhere the declarations reading it have no effect. Declare it in :root too.` });
    }

    if (registered.get(name)?.syntax.includes('<color>') && /\blight-dark\(/i.test(value)) {
      warnings.push({ span, message: `${name} is registered as a color with @property: its light-dark() is chosen where it is declared, so a part of the page with another color-scheme keeps the color of the page. Remove the @property, or declare the two colors in the rules of each theme.` });
    }
  }

  return warnings.sort((a, b) => a.span.start - b.span.start);
}

/**
 * Tells whether a token has a value in a theme alone. A theme gives another value to tokens declared elsewhere too: a
 * selector declaring names of its own (`.card { --card-gap: 4px }`) is none.
 *
 * @param name - The name of the token.
 * @param tokens - The design tokens.
 * @returns `true` when it has.
 */
function isThemeOnly(name: string, tokens: ProjectVariables['tokens']): boolean {
  const getConditions = (declarations: readonly LocatedDeclaration[]): Set<string | undefined> => new Set(declarations.map(({ rules }) => getThemeCondition(rules)));
  const [condition, ...others] = getConditions(tokens.get(name)!);
  return condition !== undefined && !others.length && Array.from(tokens.values()).some(declarations => {
    const conditions = getConditions(declarations);
    return conditions.size > 1 && conditions.has(condition);
  });
}
