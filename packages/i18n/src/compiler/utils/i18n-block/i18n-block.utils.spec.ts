import { parseTemplate } from '@xaendar/compiler';
import { createRegistry, type ExtensionNode } from '@xaendar/compiler/extension';
import { describe, expect, it } from 'vitest';
import { i18nExtension } from '../../constants/i18n-extension.constant';
import { getBlockMarker, orderBranches, readNumberLiteral, readStringLiteral } from './i18n-block.utils';

const registry = createRegistry([i18nExtension]);
const parse = (template: string) => parseTemplate(template, registry)[0] as ExtensionNode;

describe('readStringLiteral', () => {
  it.each([
    ['\'female\'', 'female'],
    ['"male"', 'male'],
    ['\'a\\\'b\'', 'a\'b']
  ])('reads the text of %s', (written, text) => {
    expect(readStringLiteral(parse(`@select (a, ${written}) { @other { } }`).parameters[1])).toBe(text);
  });

  it.each(['`x`', '\'a\' + \'b\'', 'name', '1'])('reads nothing of %s', written => {
    expect(readStringLiteral(parse(`@plural (${written}) { @other { } }`).parameters[0])).toBeUndefined();
  });
});

describe('readNumberLiteral', () => {
  it.each([['0', 0], ['12', 12], ['1.5', 1.5], ['2.50', 2.5]])('reads %s', (written, value) => {
    expect(readNumberLiteral(parse(`@plural (n) { @case (${written}) { } @other { } }`).branches[0].parameters[0])).toBe(value);
  });

  it.each(['-1', '1e3', '0x1', '.5', 'n', '\'1\'', '1 + 1'])('reads nothing of %s', written => {
    expect(readNumberLiteral({ text: written } as never)).toBeUndefined();
  });
});

describe('getBlockMarker', () => {
  it('gives the i18n value of the block, nothing without a second parameter', () => {
    expect(getBlockMarker(parse('@plural (n, \'a|b@@c\') { @other { } }'))).toMatchObject({ meaning: 'a', description: 'b', id: 'c' });
    expect(getBlockMarker(parse('@plural (n) { @other { } }'))).toBeUndefined();
  });
});

describe('orderBranches', () => {
  it('writes the cases as written, then the categories in their order, then other, whatever the order of the template', () => {
    const node = parse('@plural (n) { @other { o } @many { m } @case (5) { c5 } @one { i } @zero { z } @case (1.50) { c15 } @few { f } @two { t } }');

    expect(orderBranches(node).map(({ selector, value }) => [selector, value])).toEqual([
      ['=5', 5], ['=1.5', 1.5], ['zero', undefined], ['one', undefined], ['two', undefined], ['few', undefined], ['many', undefined], ['other', undefined]
    ]);
  });

  it('writes the keys of a select as written, then other', () => {
    const node = parse('@select (g) { @other { o } @case (\'female\') { f } @case ("male") { m } }');

    expect(orderBranches(node).map(({ selector, value }) => [selector, value])).toEqual([['female', 'female'], ['male', 'male'], ['other', undefined]]);
    expect(orderBranches(node).map(({ branch }) => branch.kind)).toEqual(['case', 'case', 'other']);
  });
});
