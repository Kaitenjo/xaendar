/**
 * The selectors matching the whole page, or every element of it, whatever the theme.
 */
const BASE_SELECTOR = /^(?:(?:html|:root)(?::root)*|body|:host|\*|&|(?:\*|:root)?::(?:before|after|backdrop))$/i;

/**
 * What a list of selectors is split by, with the strings and the escaped characters, whose commas and parentheses split
 * nothing.
 */
const SELECTOR_PART = /"[^"]*"|'[^']*'|\\[^]|[,()]|$/g;

/**
 * How much of a rule is shown: enough to know it.
 */
const SHOWN_LENGTH = 200;

/**
 * The conditions found so far: the declarations of a block share the array of their rules.
 */
const CONDITIONS = new WeakMap<readonly string[], { readonly condition: string | undefined }>();

/**
 * Tells what must hold for a declaration to apply: a theme (`dark` for `[data-theme="dark"]`, for `.dark` and for
 * `@media (prefers-color-scheme: dark)`, which say the same), or any other selector and condition.
 *
 * @param rules - The rules holding the declaration, from the outermost.
 * @returns The condition, `undefined` when the declaration always holds, or when what makes it hold is not known, as in a
 *   mixin of Sass.
 */
export function getThemeCondition(rules: readonly string[]): string | undefined {
  let found = CONDITIONS.get(rules);
  if (!found) {
    found = { condition: findThemeCondition(rules) };
    CONDITIONS.set(rules, found);
  }

  return found.condition;
}

/**
 * Finds what {@link getThemeCondition} tells.
 *
 * @param rules - The rules holding the declaration, from the outermost.
 * @returns The condition.
 */
function findThemeCondition(rules: readonly string[]): string | undefined {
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
    } else if (!matchesPage(rule)) {
      conditions.push(rule);
    }
  }

  if (!conditions.length) {
    return undefined;
  }

  const condition = conditions.join(' ');
  // `:root:not([data-theme="light"])` in a dark media query is the dark theme
  return /\b(?:dark|light)\b/i.exec(condition.replace(/:not\([^)]*(?:\)|$)/g, ''))?.[0].toLowerCase() ?? condition;
}

/**
 * Tells whether one of the selectors of a rule matches the whole page whatever the theme. A `:where()` or an `:is()` which is
 * a whole selector is the list it holds, as deep as they are nested: `:where(:root, :host)` only lowers the specificity.
 *
 * @param rule - The selectors.
 * @returns `true` when one does.
 */
function matchesPage(rule: string): boolean {
  // The lists open around the selector being read, and whether one of the selectors of each matches the page
  const lists = [{ whole: true, matches: false }];
  // What the parentheses the selector begins with hold, `undefined` before any
  let held: boolean | undefined;
  let start = 0;
  for (const { 0: part, index } of rule.matchAll(SELECTOR_PART)) {
    if (part.length > 1) {
      continue;
    }

    const selector = rule.slice(start, index).trim();
    const list = lists.at(-1)!;
    start = index + 1;
    if (part === '(') {
      lists.push({ whole: held === undefined && /^:(?:where|is)$/i.test(selector), matches: false });
      held = undefined;
      continue;
    }

    list.matches ||= selector ? held === undefined && BASE_SELECTOR.test(selector) : !!held;
    held = undefined;
    if (part === ')' && lists.length > 1) {
      lists.pop();
      held = list.whole && list.matches;
    }
  }

  return lists[0].matches;
}

/**
 * Shortens a rule to be shown: one selecting thousands of elements would be written again for each of its declarations.
 *
 * @param rule - The selectors, or the at-rule.
 * @returns The rule, without what is too much of it.
 */
export function shortenRule(rule: string): string {
  return rule.length > SHOWN_LENGTH ? `${rule.slice(0, SHOWN_LENGTH)}…` : rule;
}
