import { compileWith } from '@xaendar/compiler/testing';
import { describe, expect, it } from 'vitest';
import { i18nExtension } from '../constants/i18n-extension.constant';

const client = async (template: string) => {
  const result = await compileWith([i18nExtension], template, { signals: ['count', 'name', 'items'] });
  expect(result.diagnostics).toEqual([]);
  return result.client!;
};

describe('generateI18nBlock', () => {
  it('renders a @plural through the runtime of the @switch, a branch for the position of each one in canonical order', async () => {
    const code = await client('@plural (count()) {\n  @other { { count() } items }\n  @one { One }\n  @case (0) { Empty }\n}');

    expect(code).toContain('import { pluralCategory as _pluralCategory } from \'@xaendar/i18n\';');
    expect(code).toContain('_switch(root, context, null, plural0$plural);');
    expect(code).toMatch(/const plural0\$plural = \{[^}]*expression: plural0\$selector,[^}]*update: _runIf,[\s\S]*condition: \[0\], block: pluralBranch0_0[\s\S]*condition: \[1\], block: pluralBranch0_1[\s\S]*condition: \[2\],\s+block: pluralBranch0_2/);
    // The case, then the category, then the other, whatever the order they are written in
    expect(code).toContain('_renderLiteralText(pluralBranch0_0, context, \'Empty\'');
    expect(code).toContain('_renderLiteralText(pluralBranch0_1, context, \'One\'');
    expect(code).toContain('_renderText(pluralBranch0_2, context');
    expect(code).toContain(' items\'');
  });

  it('selects the position of the branch in a function of the module: nothing for null, the cases, the category of the locale, the other', async () => {
    const code = await client('@plural (count()) { @case (0) { a } @case (1.50) { b } @few { c } @one { d } @other { e } }');

    expect(code).toContain([
      'function plural0$selector(context) {',
      '  const __value = this.count();',
      '  if (__value == null) {',
      '    return -1;',
      '  }',
      '  if (__value === 0) {',
      '    return 0;',
      '  }',
      '  if (__value === 1.5) {',
      '    return 1;',
      '  }',
      '  switch (_pluralCategory(__value)) {',
      '    case \'one\':',
      '      return 2;',
      '    case \'few\':',
      '      return 3;',
      '  }',
      '  return 4;',
      '}'
    ].join('\n'));
  });

  it('reads the category only when a branch is written for one', async () => {
    const code = await client('@plural (count()) { @case (0) { a } @other { b } }');

    expect(code).not.toContain('_pluralCategory(');
    // The import is the block's, whatever the branches
    expect(code).toContain('import { pluralCategory as _pluralCategory }');
  });

  it('selects the key of a @select, the other for any other value, and nothing for null', async () => {
    const code = await client('@select (name()) { @case (\'female\') { She } @other { They } @case ("male") { He } }');

    expect(code).not.toContain('@xaendar/i18n');
    expect(code).toContain([
      'function select0$selector(context) {',
      '  const __value = this.name();',
      '  if (__value == null) {',
      '    return -1;',
      '  }',
      '  if (__value === \'female\') {',
      '    return 0;',
      '  }',
      '  if (__value === \'male\') {',
      '    return 1;',
      '  }',
      '  return 2;',
      '}'
    ].join('\n'));
    expect(code).toContain('condition: [2], block: selectBranch0_2');
  });

  it('renders the branches that declare nothing inline into the scope of the block, and the others in a scope of their own', async () => {
    const code = await client('@select (name()) { @case (\'a\') { <b #r>x</b> } @other { y } }');

    expect(code).toMatch(/condition: \[0\], block: selectBranch0_0 \}/);
    expect(code).toMatch(/condition: \[1\], block: selectBranch0_1, base: \d+, size: \d+, nodes: \[0\]/);
    expect(code).toContain('function selectBranch0_0(selectBranch0_0, parentContext, anchor, nodeStrategy) {');
  });

  it('lists the variables of the template the selector reads, so that the block selects again when they change', async () => {
    const code = await client('@for (item of items(); track item) { <li>@plural (item.n) { @one { x } @other { y } } tail</li> }');

    expect(code).toMatch(/const for0__li0__plural0\$plural = \{[^}]*reads: _reads0,/);
    expect(code).toContain('const __value = _read(context, 0, 5).n;');
    expect(code).toContain('_switch(for0__li0, context, null, for0__li0__plural0$plural);');
  });

  it('gives the last block of its parent no anchor, and keeps the one of a block followed by a node', async () => {
    expect(await client('<p></p>@select (name()) { @other { x } }')).toMatch(/const select1\$select = \{[^}]*last: true,/);
    expect(await client('@select (name()) { @other { x } }<p></p>')).not.toMatch(/last: true/);
  });

  it('imports nothing of the package for a template with no @plural', async () => {
    expect(await client('<h1 i18n>Hello</h1>@select (name()) { @other { x } }')).not.toContain('@xaendar/i18n');
    expect(await client('<h1>Hello</h1>')).not.toContain('@xaendar/i18n');
  });

  it('compiles an empty branch to a function rendering nothing', async () => {
    const code = await client('@select (name()) { @other { } }');

    expect(code).toContain('function selectBranch0_0(selectBranch0_0, context) {\n}');
  });
});
