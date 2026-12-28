import { parseTemplate } from '@xaendar/compiler';
import { ASTNodeType, createRegistry, type ElementNode, type ExtensionNode } from '@xaendar/compiler/extension';
import { describe, expect, it } from 'vitest';
import { i18nExtension } from '../constants/i18n-extension.constant';
import { colorI18nBlock } from './color-i18n-block.state';
import { colorI18nElement } from './color-i18n-element.state';

const registry = createRegistry([i18nExtension]);
const textOf = (template: string, { span }: { span: { start: number, end: number } }) => template.slice(span.start, span.end);

describe('colorI18nElement', () => {
  it('colors the name of each marker as a decorator', () => {
    const template = '<p i18n.alt="d" alt="x" i18n="m|d@@i" i18n.title="e" title="y">Hi</p>';
    const element = parseTemplate(template, registry)[0] as ElementNode;
    const tokens = colorI18nElement(element);

    expect(tokens.map(token => textOf(template, token))).toEqual(['i18n', 'i18n.alt', 'i18n.title']);
    expect(tokens.every(({ type }) => type === 'decorator')).toBe(true);
  });

  it('colors only the markers an element has', () => {
    const template = '<b i18n>Hi</b><i i18n.title="a" title="b"></i>';
    const [bold, italic] = parseTemplate(template, registry) as ElementNode[];

    expect(colorI18nElement(bold).map(token => textOf(template, token))).toEqual(['i18n']);
    expect(colorI18nElement(italic).map(token => textOf(template, token))).toEqual(['i18n.title']);
  });

  it('colors nothing in an element with no marker', () => {
    const [plain] = parseTemplate('<b>Hi</b>', registry) as ElementNode[];

    expect(colorI18nElement(plain)).toEqual([]);
  });
});

describe('colorI18nBlock', () => {
  it('colors the keyword of the block and the ones of its branches, but the case of the compiler', () => {
    const template = '@plural (n()) { @case (0) { None } @one { One } @other { Other } } @select (s()) { @case (\'a\') { A } @other { B } }';
    const [plural, select] = parseTemplate(template, registry).filter((node): node is ExtensionNode => node.type === ASTNodeType.Extension);

    expect(colorI18nBlock(plural).map(token => textOf(template, token))).toEqual(['@plural', '@one', '@other']);
    expect(colorI18nBlock(select).map(token => textOf(template, token))).toEqual(['@select', '@other']);
    expect(colorI18nBlock(plural).every(({ type }) => type === 'decorator')).toBe(true);
  });
});
