import { describe, expect, it } from 'vitest';
import { getThemeCondition } from './theme-condition.utils';

describe('getThemeCondition()', () => {
  it.each([[], [':root'], ['html, .light'], [':root', '&'], [':host'], ['*, ::before'], ['@layer base', ':root'], ['@theme'], ['@media screen', ':root'], ['@mixin dark', '.dark']])('finds none for %j', (...rules) => {
    expect(getThemeCondition(rules)).toBeUndefined();
  });

  it.each([
    [['[data-theme="dark"]'], 'dark'],
    [['.Light'], 'light'],
    [[':root', '&.dark'], 'dark'],
    [['@media (prefers-color-scheme: dark)', ':root:not([data-theme="light"])'], 'dark'],
    [['.high-contrast', '.panel'], '.high-contrast .panel'],
    [['@supports (color: oklch(0 0 0))', ':root'], '@supports (color: oklch(0 0 0))']
  ])('finds the one of %j', (rules, condition) => {
    expect(getThemeCondition(rules)).toBe(condition);
  });
});
