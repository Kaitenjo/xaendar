import { compileWith } from '@xaendar/compiler/testing';
import { compileServer } from '@xaendar/ssr-compiler';
import { describe, expect, it } from 'vitest';
import { i18nExtension } from '../constants/i18n-extension.constant';

const server = async (template: string) => {
  const result = await compileWith([i18nExtension], template, { signals: ['count', 'name'], server: compileServer });
  expect(result.diagnostics).toEqual([]);
  return result.server!;
};

describe('generateServerI18nBlock', () => {
  it('selects the branch with the function of the module, and writes the markers of a @switch', async () => {
    const code = await server('@plural (count()) { @case (0) { Empty } @one { One } @other { { count() } items } }');

    expect(code).toContain([
      '  {',
      '    const __index = plural0$selector.call(this, context);',
      '    if (__index === 0) {',
      '      out.push(\'<!--xd-switch:0-->\');',
      '      pluralBranch0_0.call(this, out, context);',
      '    } else if (__index === 1) {',
      '      out.push(\'<!--xd-switch:1-->\');',
      '      pluralBranch0_1.call(this, out, context);',
      '    } else if (__index === 2) {',
      '      out.push(\'<!--xd-switch:2-->\');',
      '      pluralBranch0_2.call(this, out, context);',
      '    } else {',
      '      out.push(\'<!--xd-switch-->\');',
      '    }',
      '  }'
    ].join('\n'));
    expect(code).toContain('function pluralBranch0_0(out, parentContext) {');
    expect(code).toContain('out.push(\'Empty\');');
    expect(code).toContain('import { pluralCategory as _pluralCategory } from \'@xaendar/i18n\';');
  });

  it('closes the block with the marker of the anchor of the browser, unless it is the last node of its parent', async () => {
    expect(await server('@select (name()) { @other { x } }<p></p>')).toContain('out.push(\'<!--/xd-switch--><p></p>\');');
    expect(await server('<p></p>@select (name()) { @other { x } }')).not.toContain('<!--/xd-switch-->');
  });

  it('names the functions of the branches as the browser does, and escapes what they write', async () => {
    const code = await server('<b>@select (name()) { @case (\'a\') { <i>{ name() }</i> & } @other { } }</b>');

    expect(code).toContain('function b0__selectBranch0_0(out, parentContext) {');
    expect(code).toContain('_escapeText(this.name())');
    expect(code).toContain('function b0__selectBranch0_1(out, parentContext) {');
    // The server reads the globals of the browser through globalThis, where they are undefined
    expect((await server('@select (window.name) { @other { } }'))).toContain('globalThis');
  });

  it('imports nothing of the package for a @select', async () => {
    expect(await server('@select (name()) { @other { x } }')).not.toContain('@xaendar/i18n');
  });
});
