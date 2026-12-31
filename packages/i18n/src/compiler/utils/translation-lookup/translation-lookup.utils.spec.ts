import { describe, expect, it, vi } from 'vitest';
import type { I18nMessage } from '../../types/i18n-message.type';
import { checkTranslations, findTranslation, parseTranslation } from './translation-lookup.utils';

const message: I18nMessage = { id: 'a', kind: 'code', text: 'Hello, {name}!', explicitId: true, placeholders: [{ name: 'name', kind: 'interpolation', expression: 'name' }], span: { start: 3, end: 9 } };

describe('findTranslation', () => {
  it('gives the translation the catalog holds for the id', () => {
    expect(findTranslation(message, { locale: 'it', catalog: { a: 'Ciao, {name}!' } }, 'code', vi.fn())).toBe('Ciao, {name}!');
  });

  it('never reads the prototype of the catalog', () => {
    const report = vi.fn();

    expect(findTranslation({ ...message, id: 'toString' }, { locale: 'it', catalog: {}, missing: 'ignore' }, 'code', report)).toBeUndefined();
    expect(report).not.toHaveBeenCalled();
  });

  it.each(['template', 'code'] as const)('reports a missing translation of a %s, which keeps its text, with the span of the message', origin => {
    const report = vi.fn();

    expect(findTranslation(message, { locale: 'it', catalog: { a: '' } }, origin, report)).toBeUndefined();
    expect(report).toHaveBeenCalledWith({ message: `No translation of the message "a" in the catalog of "it": its text stays the one of the ${origin}. Add "a": "Hello, {name}!" to it, translated`, span: message.span });
  });

  it('fails a missing translation when it says so, with the span of the message as the cause', () => {
    expect(() => findTranslation(message, { locale: 'it', catalog: {}, missing: 'error' }, 'code', vi.fn())).toThrow(expect.objectContaining({ message: 'No translation of the message "a" in the catalog of "it": Add "a": "Hello, {name}!" to it, translated', cause: message.span }));
  });

  it('fails an entry that is no text', () => {
    expect(() => findTranslation(message, { locale: 'it', catalog: { a: 5 as never } }, 'code', vi.fn())).toThrow('The translation of the message "a" is a text in the catalog of "it": write it as one, "a": "Hello, {name}!"');
  });
});

describe('parseTranslation', () => {
  it('reads a translation that is valid', () => {
    expect(parseTranslation(message, 'Ciao, {name}!', 'it').map(node => node.kind)).toEqual(['text', 'argument', 'text']);
  });

  it('fails one that is not, naming each problem with its column and the message', () => {
    expect(() => parseTranslation(message, 'Ciao, {nome}', 'it')).toThrow(/is not valid:\n- .*\(column 7\)\n- .*\nThe message is: Hello, \{name\}!\nIts translation is: Ciao, \{nome\}$/s);
  });
});

describe('parseTranslation of an attribute', () => {
  const refused = 'a URL running code, or loading a resource from an origin the message does not';
  const svg = 'data:image/svg+xml,<svg/>'.replace('<', '\\<');
  const translate = (tagName: string, attribute: string, translation: string) => () => parseTranslation({ ...message, kind: 'attribute', attribute, text: '/en', placeholders: [] } as I18nMessage, translation, 'it', tagName);

  it.each([
    ['image', 'href'], ['image', 'xlink:href'], ['img', 'src'], ['video', 'poster'], ['td', 'background'], ['img', 'srcset'], ['link', 'imagesrcset']
  ])('takes an SVG image for <%s %s>, which shows it, and no URL running code', (tagName, attribute) => {
    expect(translate(tagName, attribute, svg)).not.toThrow();
    expect(translate(tagName, attribute, 'javascript:x')).toThrow(refused);
    expect(translate(tagName, attribute, 'data:text/html,x')).toThrow(refused);
  });

  it.each([
    ['a', 'href'], ['a', 'xlink:href'], ['use', 'href'], ['animate', 'href'], ['a', 'ping'], ['form', 'action'], ['button', 'formaction'], ['image', 'action'],
    ['q', 'cite'], ['img', 'longdesc'], ['img', 'lowsrc'], ['img', 'dynsrc'], ['html', 'manifest'], ['div', 'itemtype'], ['menuitem', 'icon'],
    ['base', 'href'], ['embed', 'code'], ['embed', 'src'], ['frame', 'src'], ['iframe', 'src'], ['link', 'href'], ['object', 'codebase'], ['object', 'data']
  ])('takes for <%s %s>, which opens it, no SVG image nor another URL running code', (tagName, attribute) => {
    expect(translate(tagName, attribute, '/it')).not.toThrow();
    expect(translate(tagName, attribute, svg)).toThrow(refused);
    expect(translate(tagName, attribute, 'javascript:x')).toThrow(refused);
  });

  it('takes any text for an attribute holding no URL', () => {
    expect(translate('image', 'title', 'javascript:x')).not.toThrow();
  });
});

describe('checkTranslations', () => {
  it('checks the message in every catalog, naming the locale of what is missing', () => {
    const report = vi.fn();

    checkTranslations(message, { catalogs: { it: { a: 'Ciao, {name}!' }, fr: {}, de: { a: '' } } }, 'template', report);

    expect(report.mock.calls.map(([{ message: text, span }]) => [/in the catalog of "(\w+)"/.exec(text)![1], span])).toEqual([['fr', message.span], ['de', message.span]]);
  });

  it('checks nothing without catalogs', () => {
    const report = vi.fn();

    checkTranslations(message, {}, 'code', report);

    expect(report).not.toHaveBeenCalled();
  });

  it('fails a missing translation when it says so, and one that is not valid', () => {
    expect(() => checkTranslations(message, { catalogs: { it: { a: 'Ciao, {name}!' }, fr: {} }, missing: 'error' }, 'code', vi.fn())).toThrow('in the catalog of "fr"');
    expect(() => checkTranslations(message, { catalogs: { it: { a: 'Ciao, {name}!' }, fr: { a: 'Salut' } }, missing: 'ignore' }, 'code', vi.fn())).toThrow(/"fr".*is not valid/s);
  });
});
