import { describe, expect, it } from 'vitest';
import { DesignTokenProject } from '../../models/design-token-project/design-token-project.model';
import { createTemporaryProject } from '../../testing/temporary-project.testing';
import { readFileVariables } from '../file-variables/file-variables.utils';
import { describeVariable, findVariableAt, findWrittenName } from './variable-info.utils';

describe('findVariableAt()', () => {
  it('finds the name declared, given a value to, or read at an offset', () => {
    const text = '<p style.--a="{ 1 }" style="gap: var(--b)"></p><style>p { --c: 1 }</style>';
    const file = readFileVariables(text, '/a.html');

    expect(['--a', '--b', '--c'].map(name => findVariableAt(file, text.indexOf(name) + 1)?.name)).toEqual(['--a', '--b', '--c']);
    expect(findVariableAt(file, 0)).toBeUndefined();
  });
});

describe('describeVariable()', () => {
  it('gives the values, with the rules and the stylesheet of each, and the comments', () => {
    const dir = createTemporaryProject({ 'tokens.css': ':root {\n  /* The actions */\n  --a: red;\n}\n.dark/**/x {\n  /* The actions */\n  --a: blue;\n}' });
    const { variables } = new DesignTokenProject({ dir, tokens: ['tokens.css'] });

    expect(describeVariable('--a', variables)).toBe('```css\n/* tokens.css · :root */\n--a: red;\n/* tokens.css · .dark/** /x */\n--a: blue;\n```\n\nThe actions');
    expect(describeVariable('--b', variables)).toBeUndefined();
  });
});

describe('findWrittenName()', () => {
  it.each([
    ['a { color: var(|) }', ''],
    ['a { color: var( --ac|) }', '--ac'],
    ['a { color: var(--a|c, red) }', '--ac'],
    ['<p style.|', ''],
    ['<p style.--a|="">', '--a']
  ])('finds the name written in %s', (marked, name) => {
    const text = marked.replace('|', '');
    const { start, end } = findWrittenName(text, marked.indexOf('|'))!;

    expect(text.slice(start, end)).toBe(name);
  });

  it.each(['a { --a| }', 'a { color: var(--a, |) }', '<p style.color|', 'el.style.|'])('finds none in %s', marked => {
    expect(findWrittenName(marked.replace('|', ''), marked.indexOf('|'))).toBeUndefined();
  });
});
