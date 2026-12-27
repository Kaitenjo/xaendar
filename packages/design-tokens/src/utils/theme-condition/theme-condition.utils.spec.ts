import { describe, expect, it } from 'vitest';
import { getThemeCondition, shortenRule } from './theme-condition.utils';

describe('getThemeCondition()', () => {
  it.each([[], [':root'], ['html, .light'], [':root', '&'], [':host'], ['*, ::before'], ['@layer base', ':root'], ['@theme'], ['@media screen', ':root'], ['@mixin dark', '.dark'], [':where(html)'], [':where( :root, :host )'], ['.a, :is(:where(:root), .b)'], ['html:root'], [':root:root'], ['[a="("], .a\\(, :root']])('finds none for %j', (...rules) => {
    expect(getThemeCondition(rules)).toBeUndefined();
  });

  it.each([
    [['[data-theme="dark"]'], 'dark'],
    [['.Light'], 'light'],
    [[':root', '&.dark'], 'dark'],
    [['@media (prefers-color-scheme: dark)', ':root:not([data-theme="light"])'], 'dark'],
    [['.high-contrast', '.panel'], '.high-contrast .panel'],
    [[':where(.high-contrast, .panel)'], ':where(.high-contrast, .panel)'],
    [[':where(:root).contrast'], ':where(:root).contrast'],
    [[':where(:root) :where(.contrast)'], ':where(:root) :where(.contrast)'],
    [[':where(.contrast) :is(:root)'], ':where(.contrast) :is(:root)'],
    [['.contrast:not(.panel, :root)'], '.contrast:not(.panel, :root)'],
    [['.contrast)'], '.contrast)'],
    [['@supports (color: oklch(0 0 0))', ':root'], '@supports (color: oklch(0 0 0))']
  ])('finds the one of %j', (rules, condition) => {
    expect(getThemeCondition(rules)).toBe(condition);
  });
});

describe('shortenRule()', () => {
  it('leaves a rule as it is, but the end of a very long one', () => {
    expect([shortenRule(':root'), shortenRule('a'.repeat(1000))]).toEqual([':root', `${'a'.repeat(200)}…`]);
  });
});
