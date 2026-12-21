import { describe, expect, it } from 'vitest';
import { addXaendarPackage } from './xaendar-packages.utils';

describe('addXaendarPackage()', () => {
  it('records the package of Xaendar a path leads to, by its name', () => {
    const packages = new Set<string>();

    expect(addXaendarPackage(packages, '@xaendar/directives')).toBe(true);
    expect(addXaendarPackage(packages, '@xaendar/core/signals')).toBe(true);
    expect(packages).toEqual(new Set(['@xaendar/directives', '@xaendar/core']));
  });

  it('records nothing for another path', () => {
    const packages = new Set<string>();

    expect(addXaendarPackage(packages, 'lit')).toBe(false);
    expect(addXaendarPackage(packages, '@acme/xaendar')).toBe(false);
    expect(addXaendarPackage(packages, './card/card.xd.component')).toBe(false);
    expect(packages.size).toBe(0);
  });
});
