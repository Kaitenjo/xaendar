import { describe, expect, it } from 'vitest';
import { isLinear } from '../../testing/time-growth.testing';
import { CSS_UNITS, parseStyleDeclarations, readStyleDeclarations, readStyleValue, splitClasses, stylePriority, styleValue, toCssPropertyName } from './css.util';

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
    const create = (length: number): string[] => Array.from({ length }, (_, i) => `c${i % (length / 2)}`);
    const classes = create(40_000);

    expect(splitClasses(classes.join(' '))).toEqual(classes.slice(0, 20_000));
    expect(isLinear(splitClasses, 5_000, length => create(length).join(' '))).toBe(true);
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

  it('keeps the last value of a property declared with !important, as the browser applies it, at its place', () => {
    expect(parseStyleDeclarations('color: red !important; margin: 0; color: blue')).toEqual(['color', 'red !important', 'margin', '0']);
    expect(parseStyleDeclarations('--a: x; --a: y !important; --a: z !important; --a: w')).toEqual(['--a', 'z !important']);
    const many = Array.from({ length: 20 }, (_, i) => `--v${i}: ${i}`).join('; ');
    expect(parseStyleDeclarations(`--a: x !important; ${many}; --a: y; --b: 1; --b: 2 !important; --b: 3`)!.filter((_, i) => i % 2 === 0 || i < 2)).toEqual(expect.arrayContaining(['--a', 'x !important']));
    expect(parseStyleDeclarations(`--a: x !important; ${many}; --a: y; --b: 1; --b: 2 !important; --b: 3`)!.slice(0, 2)).toEqual(['--a', 'x !important']);
    expect(parseStyleDeclarations(`--a: x !important; ${many}; --a: y; --b: 1; --b: 2 !important; --b: 3`)!.slice(-2)).toEqual(['--b', '2 !important']);
  });

  it('keeps the last value of a property whose name is also the value of an earlier one', () => {
    expect(parseStyleDeclarations('will-change: transform; transform: none; transform: scale(2)')).toEqual(['will-change', 'transform', 'transform', 'scale(2)']);
  });

  it('keeps the last value of each property of many declarations, in a time linear in their number', () => {
    const create = (length: number): string => Array.from({ length }, (_, i) => `--v${i % (length / 2)}: ${i}`).join('; ');
    const parsed = parseStyleDeclarations(create(40_000))!;

    expect(parsed.length).toBe(40_000);
    expect(parsed.slice(0, 4)).toEqual(['--v0', '20000', '--v1', '20001']);
    expect(isLinear(parseStyleDeclarations, 5_000, create)).toBe(true);
    expect(parseStyleDeclarations(Array.from({ length: 40 }, (_, i) => `--v${i}: ${i}`).join(';'))!.length).toBe(80);
  });

  it('closes a block, a string or a URL left open by the end of the text', () => {
    expect(parseStyleDeclarations('a: b; background: url(x;y')).toEqual(['a', 'b', 'background', 'url(x;y']);
    expect(parseStyleDeclarations('a: b; c: (d; e: [f')).toEqual(['a', 'b', 'c', '(d; e: [f']);
    expect(parseStyleDeclarations('a: b; c: "d; e: f')).toEqual(['a', 'b', 'c', '"d; e: f']);
    expect(parseStyleDeclarations('a: b; c: url(d e')).toEqual(['a', 'b']);
    expect(parseStyleDeclarations('a: url(b   ')).toEqual(['a', 'url(b']);
    expect(parseStyleDeclarations('a: url(b\\')).toEqual(['a', 'url(b\\']);
    expect(parseStyleDeclarations('a: "b\\')).toEqual(['a', '"b\\']);
  });

  it('keeps the ; and the : inside every block, a } ending nothing', () => {
    expect(parseStyleDeclarations('--x: { a: b; c: d }; --y: [a; b]; --z: f(a; b: c); color: red')).toEqual([
      '--x', '{ a: b; c: d }',
      '--y', '[a; b]',
      '--z', 'f(a; b: c)',
      'color', 'red'
    ]);
    expect(parseStyleDeclarations('--a: x; { --b: y }; --c: z')).toEqual(['--a', 'x', '--c', 'z']);
  });

  it('leaves out a declaration holding a ), a ] or a } closing no block, which the browser drops', () => {
    expect(parseStyleDeclarations('a: b) c; d: e')).toEqual(['d', 'e']);
    expect(parseStyleDeclarations('--x: (]; a); --y: [)]; --z: x } --w: y; color: red')).toEqual(['color', 'red']);
    expect(parseStyleDeclarations('color: red; } --b: y')).toEqual(['color', 'red']);
  });

  it('drops the comments, standing for a space, and the rest of the text after a comment left open', () => {
    expect(parseStyleDeclarations('color: red; /* note */ background: blue')).toEqual(['color', 'red', 'background', 'blue']);
    expect(parseStyleDeclarations('color: red; /* a; b */ background: blue')).toEqual(['color', 'red', 'background', 'blue']);
    expect(parseStyleDeclarations('--a /* n */ : x/**/y /* ; */ !important; --b: z /*; c: d')).toEqual(['--a', 'x y !important', '--b', 'z']);
    expect(parseStyleDeclarations('content: "/* a */"; --a: x !/**/important')).toEqual(['content', '"/* a */"', '--a', 'x !important']);
  });

  it('ends a string at a line break it does not escape, leaving out its declaration', () => {
    expect(parseStyleDeclarations('--a: a"b\n; --b: z"; --c: w')).toEqual(['--b', 'z"; --c: w']);
    expect(parseStyleDeclarations('--a: \'a\\\nb\'; --b: \'a\\\r\nb\'; --c: \'a\fb; --d: z')).toEqual(['--a', '\'a\\\nb\'', '--b', '\'a\\\r\nb\'', '--d', 'z']);
    // The quote after a bad string opens another one
    expect(parseStyleDeclarations('--a: "a\rb"; --b: z')).toBeUndefined();
  });

  it('reads a URL without quotes up to its first ) it does not escape, leaving out a bad one', () => {
    expect(parseStyleDeclarations('--a: url(a\\)b;c); --b: url( a;b ); --c: url( "a;b" ); --d: z')).toEqual(['--a', 'url(a\\)b;c)', '--b', 'url( a;b )', '--c', 'url( "a;b" )', '--d', 'z']);
    expect(parseStyleDeclarations('color: red; background: url(it\'s.png); color: blue')).toEqual(['color', 'blue']);
    const bad = ['url(a"b\\);c)', 'url(a"b)', 'URL(a(b)', 'url(a b;c)', 'url(a\u0001b)', 'url(a\u007Fb)', 'url(a\\\nb)', '\\75rl(a"b)', 'u\\72 l(a"b)'];
    for (let i = 0; i < bad.length; i++) {
      expect(parseStyleDeclarations(`--a: ${bad[i]}; --b: z`), bad[i]).toEqual(['--b', 'z']);
    }

    // A hash, an at-keyword or another name before the ( opens a block, where strings count
    expect(parseStyleDeclarations('--a: #url(";"); --b: @url(";"); --c: --url(";"); --d: a\\:url(";"); --e: \\#url(a"b)')).toEqual(['--a', '#url(";")', '--b', '@url(";")', '--c', '--url(";")', '--d', 'a\\:url(";")', '--e', '\\#url(a"b)']);
  });

  it('reads the escapes of the names, the : and the ; they escape included', () => {
    expect(parseStyleDeclarations('--a\\:b: x; --c: d\\; e; \\63 olor: red; --f\\\n: g; --h\\')).toEqual(['--a:b', 'x', '--c', 'd\\; e', 'color', 'red', '--f\\', 'g']);
    expect(parseStyleDeclarations('\\63\r\nolor: red; --a\\0 : 1; --b\\110000 : 2; --c\\d800 : 3; --d\\1F600 : 4')).toEqual(['color', 'red', '--a\uFFFD', '1', '--b\uFFFD', '2', '--c\uFFFD', '3', '--d\u{1F600}', '4']);
    // In a value, as in a long name, an escape stays as written
    expect(parseStyleDeclarations('--a: abcdef\\3B url(a); grid-area: 1 / 2')).toEqual(['--a', 'abcdef\\3B url(a)', 'grid-area', '1 / 2']);
  });

  it('returns undefined when there is no declaration', () => {
    expect(parseStyleDeclarations('')).toBeUndefined();
    expect(parseStyleDeclarations(' ; ')).toBeUndefined();
  });

  it('reads long runs of comments and blocks left open', () => {
    expect(parseStyleDeclarations(`a: x${'/**/'.repeat(40_000)}y`)).toEqual(['a', `x${' '.repeat(40_000)}y`]);
    expect(parseStyleDeclarations(`a: ${'('.repeat(40_000)}`)).toEqual(['a', '('.repeat(40_000)]);
    expect(parseStyleDeclarations(`a: ${'(['.repeat(20_000)}${'])'.repeat(20_000)}; b: c`)![2]).toBe('b');
    // A ) closes no [: the blocks stay open
    expect(parseStyleDeclarations(`a: ${'['.repeat(20_000)}${')'.repeat(20_000)}; b: c`)).toBeUndefined();
    expect(parseStyleDeclarations(`a: ${'url(x) '.repeat(10_000)}`)![1].length).toBe(69_999);
  });

  it.each<[string, (length: number) => string]>([
    ['comments', length => `a: x${'/**/'.repeat(length)}y`],
    ['blocks left open', length => `a: ${'('.repeat(length)}`],
    ['blocks in one another', length => `a: ${'(['.repeat(length / 2)}${'])'.repeat(length / 2)}; b: c`],
    ['blocks closed by another bracket', length => `a: ${'['.repeat(length / 2)}${')'.repeat(length / 2)}; b: c`],
    ['URLs', length => `a: ${'url(x) '.repeat(length / 4)}`]
  ])('reads a long run of %s in a time linear in its length', (_run, create) => {
    expect(isLinear(parseStyleDeclarations, 5_000, create)).toBe(true);
  });
});

describe('readStyleDeclarations()', () => {
  it('keeps every declaration in the order they are written', () => {
    expect(readStyleDeclarations('height: 100vh; height: 100dvh; color: red !important; color: blue')).toEqual(['height', '100vh', 'height', '100dvh', 'color', 'red !important', 'color', 'blue']);
    expect(readStyleDeclarations(' ; ')).toBeUndefined();
  });
});

describe('readStyleValue()', () => {
  it('reads a value back without its comments', () => {
    expect(readStyleValue('color', ' red /* note */ ')).toBe('red');
    expect(readStyleValue('--a', 'x !important')).toBe('x !important');
    expect(readStyleValue('content', '"a;b"')).toBe('"a;b"');
  });

  it('leaves out a value that would not stay that one declaration', () => {
    const values = ['red; position: fixed', 'red;', 'red(', 'red /*', '"a', 'url(a', 'a"b\n', 'a)', 'url(a"b)', 'red\\', 'red\\ ', '', '!important'];
    for (let i = 0; i < values.length; i++) {
      expect(readStyleValue('color', values[i]), values[i]).toBeUndefined();
    }

    expect(readStyleValue('color', 'red\\\\')).toBe('red\\\\');
    // Another name
    expect(readStyleValue('--a:b', 'c')).toBeUndefined();
    expect(readStyleValue('Color', 'red')).toBeUndefined();
  });

  it('leaves out, in a rule, a value holding a brace, in a string or a URL too, which a browser could read as the end of the rule', () => {
    const values = ['hover { color: red }', '{ a }', 'a } b', 'url({)', 'url(a]}*/)', '"{"', '\'}\'', '<!--url(a")}*{color:red}")', 'U+1url(")}*{color:red}")'];
    for (let i = 0; i < values.length; i++) {
      expect(readStyleValue('--a', values[i], true), values[i]).toBeUndefined();
    }

    expect(readStyleValue('--a', '{ a }')).toBe('{ a }');
    expect(readStyleValue('content', '"}"')).toBe('"}"');
    // Every browser reads a URL there: its brackets and comments open nothing
    expect(readStyleValue('--a', 'url([/*) [a]', true)).toBe('url([/*) [a]');
  });

  it('reads <!-- as a token of its own, before which url( opens a URL', () => {
    expect(readStyleValue('--a', '<!--url(a"); position: fixed; --q: ")')).toBeUndefined();
    expect(readStyleDeclarations('--a: <!--url(a"b); color: red')).toEqual(['color', 'red']);
    expect(readStyleDeclarations('--a: a<!--url(a;b); --b: <!-url(x")")')).toEqual(['--a', 'a<!--url(a;b)', '--b', '<!-url(x")")']);
  });

  it('leaves out a URL after a character outside ASCII older browsers take in a name, when as a function it holds a block or a comment', () => {
    const values = ['\u00D7url(a/*)"*/); position: fixed; x: "', 'a\u00D7url(a[b)', '\u00F7url(a{b)'];
    for (let i = 0; i < values.length; i++) {
      expect(readStyleValue('--a', values[i]), values[i]).toBeUndefined();
    }

    expect(readStyleDeclarations('--a: \u00D7url(a[b); color: red')).toEqual(['color', 'red']);
    expect(readStyleValue('--a', '\u00D7url(a.png)')).toBe('\u00D7url(a.png)');
    expect(readStyleValue('--a', 'url(a/*)')).toBe('url(a/*)');
    // A name for every reading: a function, whose comment is left open
    expect(readStyleValue('--a', '\u00B7url(a/*)')).toBeUndefined();
  });

  it('reads a NUL as U+FFFD: part of a name, and of a URL without quotes', () => {
    expect(readStyleValue('--a', '\0url(a/*)')).toBeUndefined();
    expect(readStyleValue('--a', '\0url(a)')).toBe('\0url(a)');
    expect(readStyleValue('--a', 'url(a\0b)')).toBe('url(a\0b)');
  });

  it('reads the whole escape of a URL without quotes, the white space ending a hexadecimal one included', () => {
    expect(readStyleValue('background-image', 'url(caf\\e9 .png)')).toBe('url(caf\\e9 .png)');
    expect(readStyleValue('--a', 'url(\\31 \\32)')).toBe('url(\\31 \\32)');
    expect(readStyleValue('--a', 'url(a\\e9  b)')).toBeUndefined();
  });

  it('trims the white spaces of CSS only, and keeps an empty custom property', () => {
    expect(readStyleDeclarations('color: red\u00A0; \uFEFFcolor: blue')).toEqual(['color', 'red\u00A0', '\uFEFFcolor', 'blue']);
    expect(parseStyleDeclarations('color: red !important\u00A0; color: blue')).toEqual(['color', 'blue']);
    expect(readStyleDeclarations('--a: ; color: ; --b:!important; color: !important')).toEqual(['--a', '', '--b', ' !important']);
    expect(readStyleValue('--a', ' ')).toBe('');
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
    expect(stylePriority('red !important\u00A0')).toBe('');
  });

  it('match the priority with its escapes decoded, an escaped ! being none', () => {
    expect(stylePriority('red !\\69 mportant')).toBe('important');
    expect(styleValue('red !\\69 mportant')).toBe('red');
    expect(stylePriority('red \\!important')).toBe('');
    expect(stylePriority('red \\\\!important')).toBe('important');
    expect(parseStyleDeclarations('color: red !\\69 mportant; color: blue')).toEqual(['color', 'red !important']);
  });

  it('read a long run of whitespace in linear time', () => {
    const create = (length: number): string => `red${' '.repeat(length)}x`;
    const value = create(200_000);

    expect(stylePriority(value)).toBe('');
    expect(styleValue(value)).toBe(value);
    expect(parseStyleDeclarations(`color: ${value}`)).toEqual(['color', value]);
    for (const read of [stylePriority, styleValue, (value: string) => parseStyleDeclarations(`color: ${value}`)]) {
      expect(isLinear(read, 25_000, create)).toBe(true);
    }
  });
});
