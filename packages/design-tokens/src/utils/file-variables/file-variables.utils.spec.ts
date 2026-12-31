import { describe, expect, it } from 'vitest';
import { readFileVariables } from './file-variables.utils';

describe('readFileVariables()', () => {
  it('reads a stylesheet', () => {
    const { declarations, uses, named, known, reads } = readFileVariables('a { --a: var(--b) }', '/a.css');

    expect([declarations.length, uses.length, named, known, reads]).toEqual([1, 1, [], [], []]);
  });

  it('reads a script, where no var() is checked', () => {
    const { uses, declarations, registered, named, reads } = readFileVariables('x = { "--a": "var(--b)" }', '/a.tsx');

    expect([uses, declarations, registered.size, named.length, reads]).toEqual([[], [], 0, 1, ['--b']]);
  });

  it('reads the styles of a component file and its style attributes, each in its place', () => {
    const text = `<template>
  <!-- <style>a { --no: 1 }</style> -->
  <p :style="{ '--a': x, color: 'var(--b)' }" style="gap: var(--c, 1px)" style.color='{ "var(--d)" }' title="var(--no)">var(--no)</p>
</template>
<style lang="scss" scoped>
// comment
@import 'theme';
@property --e { syntax: "<color>" }
:root { --f: var(--g); --h-#{$x}: 1 }
@function --j(--k) { result: 1 }
</style>
<style>b { --i: 1 }</style>`;
    const { declarations, uses, named, registered, prefixes, known, imports } = readFileVariables(text, '/a.vue');

    expect([declarations.map(({ name }) => name), uses.map(({ name, fallback }) => [name, fallback]), named.map(({ name }) => name)]).toEqual([['--f', '--i'], [['--g', false], ['--b', false], ['--c', true], ['--d', false]], ['--a']]);
    expect([...declarations, ...uses, ...named].every(({ name, span }) => text.slice(span.start, span.end) === name)).toBe(true);
    expect([Array.from(registered.keys()), prefixes, known, imports]).toEqual([['--e'], ['--h-'], ['--k'], ['theme']]);
  });

  it('reads a style whose tag holds a closing bracket in a string or in braces, or leaves one of them open', () => {
    const styles = ['<style title="a > b" lang="scss">// c\n--a: 1</style>', '<style define:vars={{ b: c > 1 }}>--b: 1</style>', '<style {>--c: 1</style>', '<style ">--d: 1</style>'];
    const { declarations } = readFileVariables(styles.join('\n'), '/a.astro');

    expect(declarations.map(({ name, rules }) => [name, rules])).toEqual([['--a', []], ['--b', []], ['--c', []], ['--d', []]]);
  });

  it('takes a style or a comment never closed for a text', () => {
    const { declarations, named } = readFileVariables('<style>--a: 1</style><!-- <style> --><script>x = "<!--" + "<style>"; y = { "--b": 1 }</script>', '/a.vue');

    expect([declarations.map(({ name }) => name), named.map(({ name }) => name)]).toEqual([['--a'], ['--b']]);
    expect(readFileVariables('<style </style>--b: 1', '/a.vue').named.map(({ name }) => name)).toEqual(['--b']);
  });

  it.each([
    ['a.html', '<!--', ''],
    ['a.html', '<style>', ''],
    ['a.html', '<style ', ''],
    ['a.html', '<style {', '</style>'],
    ['a.html', '<style>--a: 1</style>', ''],
    ['a.ts', 'import ', ''],
    ['a.ts', ' ', '"--a"'],
    ['a.ts', '@cssprop {', '--a'],
    ['a.ts', '.css?', '--a'],
    ['a.ts', '.css?', '\r"--a'],
    ['a.svelte', ' ', '{--a'],
    ['a.ts', '--é', ''],
    ['a.ts', 'é--a', ''],
    ['a.html', '--é', ''],
    ['a.svelte', '--\u2028', '']
  ])('reads %s made of many %j in a time growing with their number', (path, repeated, after) => {
    const start = process.cpuUsage();
    readFileVariables(`styleUrls: "${repeated.repeat(150_000 / repeated.length)}${after}`, path);
    readFileVariables(`styleUrls: ${repeated.repeat(150_000 / repeated.length)}${after}`, path);
    expect(process.cpuUsage(start).user / 1000).toBeLessThan(1500);
  });

  it.each(['a.ts', 'a.svelte'])('reads in %s a name going on with thousands of spaces in a time growing with their number', path => {
    const start = process.cpuUsage();
    readFileVariables(` --a${'\u2028'.repeat(150_000)}`, path);
    expect(process.cpuUsage(start).user / 1000).toBeLessThan(1500);
  });

  it('reads the names given to a component of Svelte as attributes, which are none elsewhere', () => {
    const text = '<Slider --rail-color="black"\n  --track-color = {c} />';
    const { named } = readFileVariables(text, '/a.svelte');

    expect(named.map(({ name, span }) => [name, text.slice(span.start, span.end)])).toEqual([['--rail-color', '--rail-color'], ['--track-color', '--track-color']]);
    expect(readFileVariables(text, '/a.html').named).toEqual([]);
  });

  it('reads the beginning of a name an interpolation in braces makes in a style attribute', () => {
    expect(readFileVariables('<p style="--a-{b}: {c}; color: var(--no-{b})" class="card--{d}"></p><p style="--{b}: 1">', '/a.svelte').prefixes).toEqual(['--a-', '--']);
  });

  it.each([
    ['{{ fg, \'text-color\': `${a > b}`, gap: f({ c: { d: 1 }}) }} is:global', ['--fg', '--text-color', '--gap'], []],
    ['{{ ...theme, fg }}', ['--fg'], ['--']],
    ['{{ [name]: 1 }}', [], ['--']],
    ['{theme}', [], ['--']]
  ])('reads the variables Astro gives to a style: %s', (value, names, prefixes) => {
    const read = readFileVariables(`<script define:vars={other}></script><style lang="css" define:vars=${value}>p { color: var(--fg) }</style>`, '/a.astro');

    expect(read.known).toEqual(expect.arrayContaining(names));
    expect(read.prefixes).toEqual(prefixes);
  });
});
