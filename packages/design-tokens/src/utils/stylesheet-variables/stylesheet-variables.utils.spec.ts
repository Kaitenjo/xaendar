import { describe, expect, it } from 'vitest';
import { isLinear } from '../../../../internals/src/testing/time-growth.testing';
import { readStylesheetVariables } from './stylesheet-variables.utils';

/**
 * Reads a stylesheet and gives its declarations as `rules | name: value`.
 *
 * @param text - The stylesheet.
 * @param path - Its path.
 * @returns The declarations.
 */
function declared(text: string, path = 'a.css'): string[] {
  return readStylesheetVariables(text, path).declarations.map(({ rules, name, value }) => `${rules.join(' > ')} | ${name}: ${value}`);
}

describe('readStylesheetVariables()', () => {
  it('reads the declarations with their place, the rules holding them and their comment', () => {
    const text = `/* the theme */
:root {
  /* The color
   * of the actions */
  --app-accent: #5b45e8;
  --app-gap: 4px; /* between items */
  color: red;
}
@media (prefers-color-scheme:  dark) { /* night */ :root { --app-accent: #fff } }`;
    const { declarations } = readStylesheetVariables(text, 'a.css');

    expect(declarations.map(({ name, value, rules, description }) => ({ name, value, rules, description }))).toEqual([
      { name: '--app-accent', value: '#5b45e8', rules: [':root'], description: 'The color of the actions' },
      { name: '--app-gap', value: '4px', rules: [':root'], description: 'between items' },
      { name: '--app-accent', value: '#fff', rules: ['@media (prefers-color-scheme: dark)', ':root'], description: undefined }
    ]);
    expect(declarations.map(({ span }) => text.slice(span.start, span.end))).toEqual(['--app-accent', '--app-gap', '--app-accent']);
  });

  it('leaves the comments out of the rules and of the values, which they describe', () => {
    const read = (text: string, path: string): unknown[] => readStylesheetVariables(text, path).declarations.map(({ rules, value, description }) => [...rules, value, description]);

    expect(read(':root /* light */, /* a */ [data-a="/*"] { --a: 1 /* one */ ; --b: /* two */ }', 'a.css')).toEqual([[':root , [data-a="/*"]', '1', 'one'], [':root , [data-a="/*"]', '', 'two']]);
    expect(read(':root // light\n  --a: 1px // one\n  --b: 2px', 'a.sss')).toEqual([[':root', '1px', 'one'], [':root', '2px', undefined]]);
  });

  it('reads the initial value of a registered property as a declaration, in its place', () => {
    const text = ':root { --a: 1px }\n/* The corners */\n@property --a { /* any */ syntax: "<length>"; initial-value: 2px; initial-value: 8px; }\n@property --b { initial-value:; }\n@property --c { syntax: "*" }\na { --d: 1 }';
    const { declarations, registered } = readStylesheetVariables(text, 'a.css');

    expect(declarations.map(({ name, value, rules, description }) => [name, value, rules, description])).toEqual([
      ['--a', '1px', [':root'], undefined],
      ['--a', '8px', ['@property --a'], 'The corners'],
      ['--b', '', ['@property --b'], undefined],
      ['--d', '1', ['a'], undefined]
    ]);
    expect(declarations.map(({ span }) => span.start)).toEqual([text.indexOf('--a'), text.indexOf('--a', 20), text.indexOf('--b'), text.indexOf('--d')]);
    expect(registered.get('--a')).toEqual({ syntax: '<length>', inherits: true });
    expect(declared('@property --a\n  syntax: "<color>"\n  initial-value: red', 'a.sss')).toEqual(['@property --a | --a: red']);
  });

  it('reads the properties var() reads, with their place, and whether it gives another value', () => {
    const text = 'a { color: var( --a ); margin: var(--b, var(--c)) VAR(--d,); }';
    const { uses } = readStylesheetVariables(text, 'a.css');

    expect(uses.map(({ name, fallback }) => [name, fallback])).toEqual([['--a', false], ['--b', true], ['--c', false], ['--d', true]]);
    expect(uses.map(({ span }) => text.slice(span.start, span.end))).toEqual(['--a', '--b', '--c', '--d']);
  });

  it('leaves out what is no code: comments, strings and URLs', () => {
    const text = 'a { /* var(--a) */ content: "it\'s var(--b) \\" ; --x: 1"; background: url(data:x;--c:1) url("x;y") } /* open var(--d)';
    const { declarations, uses } = readStylesheetVariables(text, 'a.css');

    expect(declarations).toEqual([]);
    expect(uses).toEqual([]);
    expect(declared('a { content: "open\n; --a: 1 } b { background: url(open')).toEqual(['a | --a: 1']);
  });

  it('keeps the braces and the strings of a value', () => {
    expect(declared(':root { --config: { a: { b: c } }; --text: "a;b"; --last: 1')).toEqual([':root | --config: { a: { b: c } }', ':root | --text: "a;b"', ':root | --last: 1']);
    expect(declared(':root { --open: { a')).toEqual([':root | --open: { a']);
    expect(declared(':root { --open: "a\\')).toEqual([':root | --open: "']);
  });

  it('reads the properties registered with @property', () => {
    const { registered, declarations } = readStylesheetVariables('@property --a { syntax: "<color>"; inherits: false } @property --b { inherits: true; } @property --c { nothing }', 'a.css');

    expect(Array.from(registered)).toEqual([['--a', { syntax: '<color>', inherits: false }], ['--b', { syntax: '*', inherits: true }], ['--c', { syntax: '*', inherits: true }]]);
    expect(declarations).toEqual([]);
  });

  it('knows the parameters of a @function and its variables, which it does not declare for the page, not what their default values read, nor the ones of a function of Sass', () => {
    const { known, uses, declarations } = readStylesheetVariables('@function --shadow(--tint <color>, /* , --no */\n --size: var(--gap)) returns <shadow> { --half: 1px; result: 0 var(--size) var(--tint) } a { font: a, --b }', 'a.css');

    expect(known).toEqual(['--tint', '--size', '--half']);
    expect(declarations).toEqual([]);
    expect(uses.map(({ name }) => name)).toEqual(['--gap', '--size', '--tint']);
    expect(readStylesheetVariables('@function shadow($tint, $size: --a) { @return $size }', 'a.scss').known).toEqual([]);
  });

  it('reads the stylesheets imported', () => {
    expect(readStylesheetVariables('@import "a.css"; @import url("b.css") screen; @use \'c\' as x; @forward "d"; @import (reference) "e";', 'a.scss').imports).toEqual(['a.css', 'b.css', 'c', 'd', 'e']);
    expect(readStylesheetVariables('@import url(a.css); @import url( b.css ) screen, print; @import "c", url(\'d\' ),\n url(e.css), "l"; @use "f" with ($font: "g", $other: "h"); @import "i" layer(j), "k"', 'a.scss').imports).toEqual(['a.css', 'b.css', 'c', 'd', 'e.css', 'l', 'f', 'i']);
  });

  it.each(['a.css', 'a.scss'])('takes an escaped quote for no string in %s', path => {
    expect(declared('.a\\"b { --a: 1 } :root { --b: 1 }', path)).toEqual(['.a\\"b | --a: 1', ':root | --b: 1']);
  });

  it.each(['a.scss', 'a.less', 'a.pcss', 'a.styl'])('takes for no comment the slashes of an unquoted URL in %s', path => {
    const { declarations } = readStylesheetVariables(':root {\n  --a: http://a.it/b;\n  --b: c, https://a.it; // --c: 1;\n  --d: 1px;\n}', path);

    expect(declarations.map(({ name, value }) => [name, value])).toEqual([['--a', 'http://a.it/b'], ['--b', 'c, https://a.it'], ['--d', '1px']]);
  });

  it('reads Sass and Less as they are written, a name made by an interpolation by its beginning', () => {
    const { prefixes, uses } = readStylesheetVariables('// var(--no)\n:root { --app-#{$name}: 1; --#{$any}: 2; a: var(--app-#{$name}) var(--b) }', 'a.scss');

    expect(prefixes).toEqual(['--app-', '--']);
    expect(uses.map(({ name }) => name)).toEqual(['--b']);
    expect(declared('.a-@{b} { --c: @d; } // --e: 1', 'a.less')).toEqual(['.a-@{b} | --c: @d']);
    expect(declared('.a { --b: 1 } #{open', 'a.scss')).toEqual(['.a | --b: 1']);
  });

  it.each([
    ['@each $k, $v in (\'--ink\': red, "--b" : 1, --c: 2) { #{$k}: #{$v} }', ['--ink', '--b', '--c'], []],
    ['$prefix: \'--app-\' !default; $other: --ui-;', [], ['--app-', '--ui-']],
    ['@include vars(\'--app\', $map)', [], ['--app']],
    ['a { #{\'--app-\' + $k}: 1; #{"--ui-#{$k}"}: 2; b: c }', [], ['--app-', '--ui-']],
    ['@function name($k) { @return \'--\' + $k }', [], ['--']],
    ['a { #{"--#{$k}"}: 1 }', [], ['--']],
    ['$p: \'--\'; a { #{$p}#{$k}: 1 }', [], ['--']],
    ['@include set(--ink, red); @include ns.set(\n  $name: --paper,\n  $value: (a: 1)\n);', [], ['--ink', '--paper']],
    ['@each $k in --a, --b { c: d } $list: --e --f; @mixin set($name: --g) { #{$name}: 1 }', [], ['--a', '--b', '--e', '--f', '--g']],
    ['$name: --#{$k}; $other: --app-#{$k}; @function name($k) { @return --#{$k} }', [], ['--', '--app-', '--']],
    ['$a: var(--no, 1); $b: card--big; $c: &--#{$k}; @include x(#{$block}--big); :root { --no: 1; transition: --no 1s }', [], []],
    ['$separator: \'--\'; .a#{$separator}b { #{$side}: 1 }', [], ['--']],
    ['$separator: \'--\'; .a#{$separator}b { color: red }', [], []],
    ['.a#{\'--\' + $k}, #{$block + \'--\' + $k} { #{$side}-top: 1 }', [], []],
    ['a[class*=\'--\'] { content: \'--\'; #{$side}: 1 }', [], []],
    ['// #{\'--\' + $k}\n/* \'--a\': 1 */ a { content: \'-- a\' }', [], []]
  ])('reads the names an interpolation wholly makes where they come from: %s', (text, known, prefixes) => {
    const read = readStylesheetVariables(text, 'a.scss');

    expect([read.known, read.prefixes]).toEqual([known, prefixes]);
  });

  it('reads where they come from the names Less, PostCSS and Stylus wholly make, which CSS does not', () => {
    expect(readStylesheetVariables('@name: ~\'--ink\'; @other: ~\'--@{k}\'; a { @{name}: red }', 'a.less').prefixes).toEqual(['--', '--ink']);
    expect(readStylesheetVariables('$name: --ink; a { $(name): red }', 'a.pcss').prefixes).toEqual(['--ink']);
    expect(readStylesheetVariables('.set(@name) { @{name}: red } a { .set(--ink) }', 'a.less').prefixes).toEqual(['--ink']);
    expect(readStylesheetVariables('=set($name)\n  #{$name}: red\na\n  +set(--ink)\n  --no: red\n  $a: 1\n  --b: 2', 'a.sass').prefixes).toEqual(['--ink']);
    expect(readStylesheetVariables('name = --ink\na\n  set(--b, red)\n  --no red', 'a.styl').prefixes).toEqual(['--ink', '--b']);
    expect(readStylesheetVariables('name = \'--ink\'\na\n  {name} red', 'a.styl').prefixes).toEqual(['--ink']);
    expect(readStylesheetVariables('a { content: \'--ink\' }', 'a.css').prefixes).toEqual([]);
  });

  it('keeps the rules after an interpolation holding a string with another one', () => {
    expect(declared('a { #{"--#{$k}"}: 1; } b { --c: #{"#{$d}"}; }', 'a.scss')).toEqual(['b | --c: #{"#{$d}"}']);
  });

  it('reads the indented syntax of Sass by its lines', () => {
    expect(declared(':root\n  --a: 1\n\n  .dark &\n    --a: 2\n.b\n  --c: 3', 'a.sass')).toEqual([':root | --a: 1', ':root > .dark & | --a: 2', '.b | --c: 3']);
  });

  it('reads the files of PostCSS as CSS, with the interpolations and the comments of a line its plugins add', () => {
    const { prefixes, imports } = readStylesheetVariables('@import "a.css"; .a { --b-$(c): 1; --$(d', 'a.postcss');

    expect([prefixes, imports]).toEqual([['--b-', '--'], ['a.css']]);
    expect(declared(':root { // it\'s\n  --a: 1;\n  & .b { --c: $d; }\n}', 'a.pcss')).toEqual([':root | --a: 1', ':root > & .b | --c: $d']);
  });

  it('reads SugarSS by its lines, a selector or a value going on after a comma', () => {
    expect(declared(':root, // all\n[data-theme="light"]\n  --a: 1,\n    2\n.b\n  --c: 3,', 'a.sss')).toEqual([':root, [data-theme="light"] | --a: 1,\n    2', '.b | --c: 3,']);
    expect(readStylesheetVariables('@property --a\n  syntax: "<color>"', 'a.sss').registered).toEqual(new Map([['--a', { syntax: '<color>', inherits: true }]]));
  });

  it('joins in the indented syntaxes the selectors of a rule past the blank lines and the comments, and no declaration', () => {
    for (const path of ['a.sass', 'a.sss']) {
      expect(declared(':root,\n\n// dark\n.dark\n  --a: 1,\n  --b: 2', path).map(line => line.replace(/^.*\| /, ''))).toEqual(['--a: 1,', '--b: 2']);
      expect(readStylesheetVariables(':root,\n\n.dark\n  --a: 1', path).declarations[0].rules).toEqual([':root, .dark']);
    }
  });

  it.each([
    [':root\n  --a 1px 2px\n  --b: 2 // x\n.c\n  --d "e"', ['--a: 1px 2px', '--b: 2', '--d: "e"']],
    [':root { --a: 1; --b 2 }\n.c{--d:3}', ['--a: 1', '--b: 2', '--d: 3']],
    [':root {\n  --a: 1\n  --b: 2\n}', ['--a: 1', '--b: 2']]
  ])('reads the names of Stylus however it is written, without the rules: %j', (text, names) => {
    expect(declared(text, 'a.styl')).toEqual(names.map(name => ` | ${name}`));
  });

  it('reads the interpolations, the registered properties and the imports of Stylus', () => {
    const { declarations, prefixes, registered, imports } = readStylesheetVariables('@require "a"\n@property --b { syntax: "<color>" }\n:root\n  --c-{d}: 1\n  --e-{f}-g 2', 'a.stylus');

    expect([declarations, prefixes, Array.from(registered.keys()), imports]).toEqual([[], ['--c-', '--e-'], ['--b'], ['a']]);
  });

  it('reads the value SugarSS accepts in the lines after a name', () => {
    expect(declared(':root\n  --a:\n    1px\n    2px // c\n  --b: 1\n.b\n  --c:\n--d: 2', 'a.sss')).toEqual([':root | --a: 1px\n    2px', ':root | --b: 1', '.b | --c: ', ' | --d: 2']);
  });

  it('reads the imports without quotes of the indented syntax of Sass, which no other language has', () => {
    const text = '@import theme, base/colors, // c\n@import #{$a}\n@import "a"\n.b\n  @import c';

    expect(readStylesheetVariables(text, 'a.sass').imports).toEqual(['a', 'theme', 'base/colors', 'c']);
    expect(readStylesheetVariables(text, 'a.scss').imports).toEqual(['a']);
  });

  it('gives one array to the declarations of a block, however many blocks are between them', () => {
    const [first, , last] = readStylesheetVariables('a { --a: 1; b { --b: 1 } --c: 1 }}', 'a.css').declarations;

    expect(first.rules).toEqual(['a']);
    expect(last.rules).toBe(first.rules);
  });

  it.each([
    ['a.css', '@property --a { syntax: "a', ' ', 'b" }'],
    ['a.css', ':root {\n/* a', ' ', 'b */\n--a: 1 }'],
    ['a.css', ':root {\n/* a', '*', 'b */\n--a: 1 }'],
    ['a.css', ':root { /* a */', '/* b */ --a: 1;', '}'],
    ['a.css', `:root { ${' '.repeat(50_000)}--a:`, '{}', '}'],
    ['a.css', `:root { /* a */${' '.repeat(50_000)}`, '--a: 1;', '}'],
    ['a.sass', 'a\n  --a: 1', ' ', '\n/* b */'],
    ['a.scss', '', ' ', '"--'],
    ['a.scss', '$a: (', '\'--a\', ', ')'],
    ['a.scss', '$a: ', 'a,\n', ''],
    ['a.scss', '', '\r', ''],
    ['a.sass', '', '\r', ''],
    ['a.css', ':root { --a', '\u2028', '}'],
    ['a.css', ':root { a: var(--a', '\u2028', '}'],
    ['a.scss', ':root { #{$a}', '\u2028', '}'],
    ['a.scss', '$a: (--a', '\u2028', ')'],
    ['a.scss', '$a: ', '--é', ':'],
    ['a.styl', ':root\n  --a', '\u2028', '']
  ])('reads %s made of %j and many %j in a time growing with their number', (path, before, repeated, after) => {
    expect(isLinear((text: string) => readStylesheetVariables(text, path), 18_000, length => before + repeated.repeat(length / repeated.length) + after)).toBe(true);
  });

  it('reads a line of millions of characters', () => {
    expect(readStylesheetVariables(`$a: --a${' b'.repeat(4_000_000)}`, 'a.scss').prefixes).toEqual(['--a']);
  });

  it('reads thousands of descriptions, and of imports left open, in a time growing with their number', () => {
    const read = (length: number): ReturnType<typeof readStylesheetVariables> => readStylesheetVariables(`:root {\n${'/* x */\n--a: 1; /* y */\n'.repeat(length)}`, 'a.css');
    const { declarations } = read(20_000);
    expect(declarations).toHaveLength(20_000);
    expect(new Set(declarations.map(({ description }) => description))).toEqual(new Set(['x']));
    expect(isLinear(read, 2_500)).toBe(true);
    expect(isLinear(length => readStylesheetVariables('@import ('.repeat(length), 'a.css'), 5_000)).toBe(true);
  });

  it('keeps the outer rules of a statement nested deeper than any stylesheet, whose memory they would exhaust', () => {
    const nested = readStylesheetVariables(`${'a{--a:1;'.repeat(20_000)}${'}'.repeat(20_000)}b{--b:2}`, 'a.css').declarations;
    expect(nested).toHaveLength(20_001);
    expect(nested[19_999].rules).toHaveLength(64);
    expect(nested[20_000].rules).toEqual(['b']);

    const indented = readStylesheetVariables(`${Array.from({ length: 70 }, (_, i) => `${' '.repeat(i)}.a`).join('\n')}\n${' '.repeat(70)}--a: 1\n.b\n --b: 2`, 'a.sass').declarations;
    expect(indented.map(({ rules }) => rules.length)).toEqual([64, 1]);
  });
});
