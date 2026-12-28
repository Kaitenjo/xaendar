import { createRegistry, type ExtensionAttributeContext } from '@xaendar/compiler/extension';
import { describe, expect, it } from 'vitest';
import { i18nExtension } from '../constants/i18n-extension.constant';
import { completeI18nAttributes } from './complete-i18n-attributes.state';

const context = (attributes: string[], attribute?: string): ExtensionAttributeContext => ({
  templatePath: '/p/a.xd.component.html',
  source: '',
  offset: 0,
  tagName: 'img',
  attributes,
  attribute,
  span: { start: 0, end: 0 },
  registry: createRegistry([i18nExtension])
});

const names = (attributes: string[], attribute?: string) => completeI18nAttributes(context(attributes, attribute)).map(({ name }) => name);

describe('completeI18nAttributes', () => {
  it('proposes i18n, and i18n.<attribute> for each attribute the element writes', () => {
    expect(names([])).toEqual(['i18n']);
    expect(names(['alt', 'title'])).toEqual(['i18n', 'i18n.alt', 'i18n.title']);
  });

  it('proposes the name an attribute is bound with once, whatever its case', () => {
    expect(names(['Title', 'attr.title', 'ATTR.alt'])).toEqual(['i18n', 'i18n.title', 'i18n.alt']);
  });

  it('proposes what the element does not mark yet', () => {
    expect(names(['i18n', 'alt', 'title', 'i18n.alt'])).toEqual(['i18n.title']);
    expect(names(['I18N', 'i18n.ALT', 'alt'])).toEqual([]);
  });

  it('leaves out the bindings and the markers', () => {
    expect(names(['class.active', 'style.color', 'attr.data.x', 'i18n.title', 'title'])).toEqual(['i18n']);
  });

  it('writes the quotes of the value of the attribute it proposes, proposing again once it is inserted', () => {
    const [, alt] = completeI18nAttributes(context(['alt']));

    expect(alt).toEqual({ name: 'i18n.alt', detail: 'Marks the attribute alt as a message to translate', insert: 'i18n.alt="$1"', retrigger: true });
    expect(completeI18nAttributes(context([]))[0].insert).toBeUndefined();
  });

  it('proposes the syntax of the value of a marker', () => {
    expect(names([], 'i18n')).toEqual(['meaning|description@@id', 'meaning|description', 'description', '@@id']);
    expect(names(['alt'], 'i18n.alt')).toEqual(names([], 'i18n'));
    expect(completeI18nAttributes(context([], 'i18n'))[0].insert).toBe('${1:meaning}|${2:description}@@${3:id}');
  });

  it('proposes nothing in the value of another attribute', () => {
    expect(names([], 'title')).toEqual([]);
    expect(names([], 'i18nx')).toEqual([]);
  });
});
