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
});
