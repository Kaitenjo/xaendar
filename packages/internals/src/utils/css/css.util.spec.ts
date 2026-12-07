import { describe, expect, it } from 'vitest';
import { CSS_UNITS, parseStyleDeclarations, splitClasses, stylePriority, styleValue, toCssPropertyName } from './css.util';

describe('CSS_UNITS', () => {
  it('holds the units of CSS in lowercase, and %', () => {
    expect(['px', 'rem', 'em', '%', 'vh', 'vw', 'deg', 'ms', 'fr', 'dvh', 'cqi'].every(unit => CSS_UNITS.has(unit))).toBe(true);
    expect(CSS_UNITS.has('foo')).toBe(false);
  });
});

describe('toCssPropertyName()', () => {
  it('converts camelCase to kebab-case', () => {
    expect(toCssPropertyName('fontSize')).toBe('font-size');
    expect(toCssPropertyName('WebkitTransform')).toBe('-webkit-transform');
    expect(toCssPropertyName('width')).toBe('width');
  });

  it('starts a vendor prefix with a hyphen however the camelCase name writes it, and gives float for cssFloat', () => {
    expect(toCssPropertyName('webkitLineClamp')).toBe('-webkit-line-clamp');
    expect(toCssPropertyName('MozAppearance')).toBe('-moz-appearance');
    expect(toCssPropertyName('msTransform')).toBe('-ms-transform');
    expect(toCssPropertyName('cssFloat')).toBe('float');
    expect(toCssPropertyName('mask')).toBe('mask');
    expect(toCssPropertyName('-webkit-line-clamp')).toBe('-webkit-line-clamp');
  });

  it('keeps a custom property as written', () => {
    expect(toCssPropertyName('--mainColor')).toBe('--mainColor');
  });
});

describe('splitClasses()', () => {
  it('splits the classes on ASCII whitespace, each once', () => {
    expect(splitClasses(' a\tb\n a  c ')).toEqual(['a', 'b', 'c']);
  });

  it('keeps each class once past the classes it searches one after the other, in a time linear in their number', () => {
    const classes = Array.from({ length: 40_000 }, (_, i) => `c${i % 20_000}`);
    const started = performance.now();

    expect(splitClasses(classes.join(' '))).toEqual(classes.slice(0, 20_000));
    expect(performance.now() - started).toBeLessThan(500);
  });

  it('returns undefined when there is no class', () => {
    expect(splitClasses('  ')).toBeUndefined();
    expect(splitClasses('')).toBeUndefined();
  });
});

describe('parseStyleDeclarations()', () => {
  it('parses the declarations into names and values', () => {
    expect(parseStyleDeclarations('display: flex; gap:4px;')).toEqual(['display', 'flex', 'gap', '4px']);
  });

  it('keeps the ; and the : inside parentheses and quotes', () => {
    expect(parseStyleDeclarations('background: url(a;b.png); content: "x;y: z"; --v: var(--w, a:b)')).toEqual([
      'background', 'url(a;b.png)',
      'content', '"x;y: z"',
      '--v', 'var(--w, a:b)'
    ]);
    expect(parseStyleDeclarations('content: \'a\\\';b\'; color: red')).toEqual(['content', '\'a\\\';b\'', 'color', 'red']);
  });

  it('normalizes !important, and lowercases the names of the properties that are not custom', () => {
    expect(parseStyleDeclarations('COLOR: red!IMPORTANT; --Accent: blue ! important; Font-Size: 2px')).toEqual([
      'color', 'red !important',
      '--Accent', 'blue !important',
      'font-size', '2px'
    ]);
  });

  it('leaves out the declarations without name or value, and keeps the last value of a property', () => {
    expect(parseStyleDeclarations('color; : red; width: ; top: !important; color: red; margin: 0; color: blue')).toEqual(['margin', '0', 'color', 'blue']);
  });

  it('keeps the last value of a property whose name is also the value of an earlier one', () => {
    expect(parseStyleDeclarations('will-change: transform; transform: none; transform: scale(2)')).toEqual(['will-change', 'transform', 'transform', 'scale(2)']);
  });

  it('keeps the last value of each property of many declarations, in a time linear in their number', () => {
    const declarations = Array.from({ length: 40_000 }, (_, i) => `--v${i % 20_000}: ${i}`);
    const started = performance.now();
    const parsed = parseStyleDeclarations(declarations.join('; '))!;

    expect(parsed.length).toBe(40_000);
    expect(parsed.slice(0, 4)).toEqual(['--v0', '20000', '--v1', '20001']);
    expect(performance.now() - started).toBeLessThan(500);
    expect(parseStyleDeclarations(Array.from({ length: 40 }, (_, i) => `--v${i}: ${i}`).join(';'))!.length).toBe(80);
  });

  it('closes a declaration left open by a parenthesis at the end of the text', () => {
    expect(parseStyleDeclarations('a: b; background: url(x;y')).toEqual(['a', 'b', 'background', 'url(x;y']);
    expect(parseStyleDeclarations('a: b) c; d: e')).toEqual(['a', 'b) c', 'd', 'e']);
  });

  it('returns undefined when there is no declaration', () => {
    expect(parseStyleDeclarations('')).toBeUndefined();
    expect(parseStyleDeclarations(' ; ')).toBeUndefined();
  });
});

describe('stylePriority() and styleValue()', () => {
  it('split a value ending with !important', () => {
    expect(stylePriority('red !important')).toBe('important');
    expect(styleValue('red !important')).toBe('red');
    expect(stylePriority('red')).toBe('');
    expect(styleValue('red')).toBe('red');
  });

  it('match the priority case-insensitively, with the whitespace around the !, and nothing else', () => {
    expect(styleValue('red\t! IMPORTANT \n')).toBe('red');
    expect(stylePriority('red!important')).toBe('important');
    expect(stylePriority('a!b')).toBe('');
    expect(stylePriority('red !important x')).toBe('');
  });

  it('read a long run of whitespace in linear time', () => {
    const value = `red${' '.repeat(200_000)}x`;
    const start = performance.now();

    expect(stylePriority(value)).toBe('');
    expect(styleValue(value)).toBe(value);
    expect(parseStyleDeclarations(`color: ${value}`)).toEqual(['color', value]);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
