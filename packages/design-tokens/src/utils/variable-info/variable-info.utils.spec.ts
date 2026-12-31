import { describe, expect, it } from 'vitest';
import { DesignTokenProject } from '../../models/design-token-project/design-token-project.model';
import { createTemporaryProject } from '../../testing/temporary-project.testing';
import { readFileVariables } from '../file-variables/file-variables.utils';
import { describeVariable, findVariableAt, findPageDeclaration, findWrittenName, listDesignTokens } from './variable-info.utils';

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
    const dir = createTemporaryProject({ 'tokens.css': ':root {\n  /* The actions */\n  --a: red;\n}\n[data-a="*/"] {\n  /* The actions */\n  --a: blue;\n}' });
    const { variables } = new DesignTokenProject({ dir, tokens: ['tokens.css'] });

    expect(describeVariable('--a', variables)).toBe('```css\n/* tokens.css · :root */\n--a: red;\n/* tokens.css · [data-a="* /"] */\n--a: blue;\n```\n\nThe actions');
    expect(describeVariable('--b', variables)).toBeUndefined();
  });

  it('leaves as text what a value and a comment hold of markdown', () => {
    const dir = createTemporaryProject({ 'tokens.css': ':root {\n  /* `a` ![x](http://e.com/x) */\n  --a: a\n````\n![x](http://e.com/x);\n}' });

    expect(describeVariable('--a', new DesignTokenProject({ dir, tokens: ['tokens.css'] }).variables)).toBe('`````css\n/* tokens.css · :root */\n--a: a\n````\n![x](http://e.com/x);\n`````\n\n\\`a\\` !\\[x\\](http://e.com/x)');
  });

  it('gives a value without a comment, and the beginning of a very long selector', () => {
    const dir = createTemporaryProject({ 'tokens.css': `${'a,'.repeat(200)} b { --a: red }` });

    expect(describeVariable('--a', new DesignTokenProject({ dir, tokens: ['tokens.css'] }).variables)).toBe(`\`\`\`css\n/* tokens.css · ${'a,'.repeat(100)}… */\n--a: red;\n\`\`\``);
  });
});

describe('listDesignTokens()', () => {
  it('lists each token once, with the value of the page rather than the one of a theme, and its comment', () => {
    expect(listDesignTokens('.dark { --a: black; --b: 1;\n  /* Only dark */\n  --c: 2 }\n:root {\n  /* The text */\n  --a: white;\n  --b: 3;\n}\n.light { --a: snow }')).toEqual([
      { name: '--a', value: 'white', description: 'The text' },
      { name: '--b', value: '3' },
      { name: '--c', value: '2', description: 'Only dark' }
    ]);
  });

  it('lists the ones @property alone gives a value', () => {
    expect(listDesignTokens('/* The corners */\n@property --a { syntax: "<length>"; inherits: true; initial-value: 8px }\n@property --b { syntax: "*"; inherits: false }\n:root { --c: 1 }')).toEqual([
      { name: '--a', value: '8px', description: 'The corners' },
      { name: '--c', value: '1' }
    ]);
  });

  it('leaves out the custom properties only an animation or a @function gives a value to', () => {
    expect(listDesignTokens('@keyframes turn { to { --angle: 1turn; --a: 2 } } @function --half(--x) { --y: 2; result: calc(var(--x) / var(--y)) } :root { --a: 1 }')).toEqual([{ name: '--a', value: '1' }]);
  });
});

describe('findPageDeclaration()', () => {
  it.each([
    [':root { --a: old } :root { --a: new }', 'new'],
    [':root { --a: new } .dark { --a: dark } @media print { :root { --a: print } } @keyframes x { to { --a: end } } @include x { :root { --a: mixin } }', 'new'],
    ['.dark { --a: dark } :where(:root) { --a: new }', 'new'],
    ['@media screen { :root { --a: new } }', 'new'],
    [':root { --a: new } @layer base { :root { --a: base } }', 'new'],
    ['@theme { --a: old } @layer base { :root { --a: new } }', 'new'],
    ['.dark { --a: dark } .light { --a: light }', 'dark'],
    ['.dark { --a: dark } @property --a { initial-value: first }', 'first'],
    ['@layer base { :root { --a: base } } @property --a { initial-value: first }', 'base']
  ])('finds the value of the page in %s', (css, value) => {
    expect(findPageDeclaration(readFileVariables(css, '/a.css').declarations).value).toBe(value);
  });

  it('takes the first one in Stylus, whose rules are not known', () => {
    expect(findPageDeclaration(readFileVariables(':root\n  --a white\n.dark\n  --a black', '/a.styl').declarations).value).toBe('white');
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
