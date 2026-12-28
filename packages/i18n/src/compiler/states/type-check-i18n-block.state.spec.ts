import { compileWith } from '@xaendar/compiler/testing';
import { describe, expect, it } from 'vitest';
import { i18nExtension } from '../constants/i18n-extension.constant';

const typeCheck = async (template: string) => {
  const { typescript, diagnostics } = await compileWith([i18nExtension], template, { signals: ['count', 'name'] });
  expect(diagnostics).toEqual([]);
  return typescript!.split('\n').map(line => line.trim()).filter(Boolean);
};

describe('typeCheckI18nBlock', () => {
  it('requires the selector of a @plural to be a number, and probes its cases', async () => {
    expect(await typeCheck('@plural (count()) { @case (0) { Empty } @case (1.5) { x } @one { One } @other { Other } }')).toEqual([
      'function typeCheck() {',
      '{',
      'const __plural0 = (root.count()) satisfies number | null | undefined;',
      'switch (__plural0) {',
      'case 0: break;',
      'case 1.5: break;',
      '}',
      '{', '}', '{', '}', '{', '}', '{', '}',
      '}',
      '}'
    ]);
  });

  it('requires the selector of a @select to be a text, probes its keys and checks the content of the branches in the order they are written', async () => {
    expect(await typeCheck('@select (name()) { @other { { count() } } @case (\'a\') { <b>{ name() }</b> } }')).toEqual([
      'function typeCheck() {',
      '{',
      'const __select0 = (root.name()) satisfies string | null | undefined;',
      'switch (__select0) {',
      'case \'a\': break;',
      '}',
      '{',
      'root.count();',
      '}',
      '{',
      'root.name();',
      '}',
      '}',
      '}'
    ]);
  });

  it('writes no probe for a block with no case', async () => {
    const lines = await typeCheck('@plural (count()) { @other { <b>{ name() }</b> } }');

    expect(lines).toContain('const __plural0 = (root.count()) satisfies number | null | undefined;');
    expect(lines.some(line => line.startsWith('switch'))).toBe(false);
  });
});
