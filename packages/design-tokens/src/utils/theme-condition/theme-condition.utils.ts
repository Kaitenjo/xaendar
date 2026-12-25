/**
 * The selectors matching the whole page, or every element of it, whatever the theme.
 */
const BASE_SELECTOR = /^(?::root|html|body|:host|\*|&|(?:\*|:root)?::(?:before|after|backdrop))$/i;

/**
 * Tells what must hold for a declaration to apply: a theme (`dark` for `[data-theme="dark"]`, for `.dark` and for
 * `@media (prefers-color-scheme: dark)`, which say the same), or any other selector and condition.
 *
 * @param rules - The rules holding the declaration, from the outermost.
 * @returns The condition, `undefined` when the declaration always holds, or when what makes it hold is not known, as in a
 *   mixin of Sass.
 */
export function getThemeCondition(rules: readonly string[]): string | undefined {
  const conditions = new Array<string>();
  for (const rule of rules) {
    if (/^@(?:media|container|supports)\b/i.test(rule)) {
      // A media type (`@media screen`) is no condition of a theme
      if (rule.includes('(')) {
        conditions.push(rule);
      }
    } else if (rule.startsWith('@')) {
      if (!/^@(?:layer|theme)\b/i.test(rule)) {
        return undefined;
      }
    } else if (!rule.split(',').some(selector => BASE_SELECTOR.test(selector.trim()))) {
      conditions.push(rule);
    }
  }

  if (!conditions.length) {
    return undefined;
  }

  const condition = conditions.join(' ');
  // `:root:not([data-theme="light"])` in a dark media query is the dark theme
  return /\b(?:dark|light)\b/i.exec(condition.replace(/:not\([^)]*\)/g, ''))?.[0].toLowerCase() ?? condition;
}
