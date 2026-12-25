import { describe, expect, it } from 'vitest';
import { readSourceVariables } from './source-variables.utils';

describe('readSourceVariables()', () => {
  it('reads the names a file gives a value to', () => {
    expect(readSourceVariables(`<div style.--a="{ x }" style="--b: 1; color: red">
      setProperty('--c', x); ({ "--d": 1 }); css\`--e : 2\`; @HostAttribute('style.--f')`).names).toEqual(['--a', '--b', '--c', '--d', '--e', '--f']);
  });

  it('reads the names a file asks for, which it gives no value to', () => {
    expect(readSourceVariables('getPropertyValue(\'--a\'); x = "var(--b, 1)"')).toEqual({ names: [], prefixes: [], reads: ['--a', '--b'] });
  });

  it('reads the beginning of a name a template literal makes, but a class or a name it reads', () => {
    expect(readSourceVariables('setProperty(`--space-${step}`, x); setProperty(`--${name}`, x); `card--${kind}`; `${block}--${kind}`; `var(--gap-${step})`').prefixes).toEqual(['--space-', '--']);
  });

  it('reads nothing from a file naming none', () => {
    expect(readSourceVariables('i - 1')).toEqual({ names: [], prefixes: [], reads: [] });
  });
});
