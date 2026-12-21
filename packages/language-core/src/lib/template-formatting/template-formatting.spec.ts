import { createRegistry } from '@xaendar/compiler';
import { fakeExtension } from '@xaendar/compiler/testing';
import { i18nExtension } from '@xaendar/i18n/compiler';
import { describe, expect, it } from 'vitest';
import { getTemplateFormatting } from './template-formatting';

const options = { indent: '  ', indentWidth: 2, printWidth: 120 };

describe('getTemplateFormatting', () => {
  it('replaces the whole template with the formatted one', () => {
    const source = '<div><p>{name}</p></div>';

    expect(getTemplateFormatting(source, options)).toEqual({ span: { start: 0, end: source.length }, newText: '<div>\n  <p>{ name }</p>\n</div>\n' });
  });

  it('keeps the i18n markers as they are written, whether the extension of the package is registered or not', () => {
    const source = '<button   i18n.title="The title@@t"  title="Close" i18n="a | b @@c">Go</button>';

    expect(getTemplateFormatting(source, options, createRegistry([i18nExtension]))).toEqual({ span: { start: 0, end: source.length }, newText: '<button i18n.title="The title@@t" title="Close" i18n="a | b @@c">Go</button>\n' });
    expect(getTemplateFormatting(source, options)).toEqual({ span: { start: 0, end: source.length }, newText: '<button i18n.title="The title@@t" title="Close" i18n="a | b @@c">Go</button>\n' });
  });

  it('lays out the blocks of a compiler extension when given its extensions, and leaves the template as it is without them', () => {
    const source = '@shout (name()) { <b>x</b> } @other { y }';

    expect(getTemplateFormatting(source, options, createRegistry([fakeExtension]))?.newText).toBe('@shout (name()) {\n  <b>x</b>\n} @other { y }\n');
    expect(getTemplateFormatting(source, options)).toBeUndefined();
  });

  it('changes nothing for a template that is already formatted, or whose layout cannot be read', () => {
    expect(getTemplateFormatting('<p></p>\n', options)).toBeUndefined();
    expect(getTemplateFormatting('<p>', options)).toBeUndefined();
  });
});
