import { parseTemplate } from '@xaendar/compiler';
import { ASTNodeType, createRegistry, type ElementNode } from '@xaendar/compiler/extension';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { i18nExtension } from '../constants/i18n-extension.constant';
import { defineI18nElement } from './define-i18n-element.state';
import { hoverI18nElement } from './hover-i18n-element.state';

const registry = createRegistry([i18nExtension]);
const root = mkdtempSync(join(tmpdir(), 'xd-hover-element-'));
mkdirSync(join(root, 'src'), { recursive: true });
mkdirSync(join(root, 'locale'));
writeFileSync(join(root, 'xaendar.json'), JSON.stringify({ i18n: { sourceLocale: 'en', locales: { it: 'locale/it.json' } } }));
writeFileSync(join(root, 'locale', 'messages.en.json'), '{\n  "home.title": "Hello, {user}!"\n}\n');
writeFileSync(join(root, 'locale', 'it.json'), '{\n  "home.title": "Ciao, {user}!"\n}\n');
const templatePath = join(root, 'src', 'home.xd.component.html');

const TEMPLATE = '<h1 i18n="greeting|On the home@@home.title" i18n.title="Close" title="Close">Hello, { user }!</h1>';

/**
 * Finds the first element of a template, with the context of the offset of a text.
 */
const at = (template: string, text: string, path = templatePath) => {
  const element = parseTemplate(template, registry).find((node): node is ElementNode => node.type === ASTNodeType.Element)!;
  return { element, context: { templatePath: path, source: template, offset: template.indexOf(text) + 1, registry } };
};

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('hoverI18nElement', () => {
  it('describes the message of the marker the cursor is on, with its translations', () => {
    const { element, context } = at(TEMPLATE, 'i18n="');
    const hover = hoverI18nElement(element, context);

    expect(hover?.span).toEqual({ start: 4, end: TEMPLATE.indexOf(' i18n.title') });
    expect(hover?.contents).toContain('**Message** `home.title`, the content of an element');
    expect(hover?.contents).toContain('Hello, {user}!');
    expect(hover?.contents).toContain('**Meaning**: greeting');
    expect(hover?.contents).toContain('| `{user}` | `user` |');
    expect(hover?.contents).toContain('| `it` | `Ciao, {user}!` |');
    expect(hover?.contents).not.toContain('Close');
  });

  it('describes the message of an attribute the cursor is on', () => {
    const { element, context } = at(TEMPLATE, 'i18n.title');
    const hover = hoverI18nElement(element, context);

    expect(hover?.contents).toContain('an attribute `title`');
    expect(hover?.contents).toContain('Close');
    expect(hover?.contents).toContain('*no translation*');
  });

  it('describes every message of the element on its tag name, opening or closing', () => {
    const open = at(TEMPLATE, 'h1 ');
    const close = at(TEMPLATE, '/h1>');

    expect(hoverI18nElement(open.element, { ...open.context, offset: 2 })?.contents.split('\n\n---\n\n')).toHaveLength(2);
    expect(hoverI18nElement(close.element, { ...close.context, offset: TEMPLATE.lastIndexOf('h1') + 1 })?.span).toEqual(open.element.closeNameSpan);
  });

  it('shows nothing elsewhere in the element', () => {
    const { element, context } = at(TEMPLATE, 'Hello, {');

    expect(hoverI18nElement(element, context)).toBeUndefined();
    expect(hoverI18nElement(element, { ...context, offset: TEMPLATE.lastIndexOf('title="Close"') + 2 })).toBeUndefined();
  });

  it('describes the message without translations when the project has no i18n section', () => {
    const { element, context } = at(TEMPLATE, 'i18n="', join(tmpdir(), 'xd-no-project-here', 'home.xd.component.html'));

    expect(hoverI18nElement(element, context)?.contents).not.toContain('Translations');
  });
});

describe('defineI18nElement', () => {
  it('leads from a marker to its key in the catalogs of the project', () => {
    const { element, context } = at(TEMPLATE, 'i18n="');
    const definitions = defineI18nElement(element, context);

    expect(definitions?.map(({ fileName }) => fileName)).toEqual([join(root, 'locale', 'messages.en.json'), join(root, 'locale', 'it.json')]);
    expect(definitions?.[1].span).toEqual({ start: 4, end: 16 });
    expect(definitions?.[1].origin).toEqual({ start: 4, end: TEMPLATE.indexOf(' i18n.title') });
  });

  it('leads from the tag name to the keys of every message of the element that a catalog holds', () => {
    const { element, context } = at(TEMPLATE, 'h1 ');

    expect(defineI18nElement(element, { ...context, offset: 2 })).toHaveLength(2);
  });

  it('leads nowhere from elsewhere, or without an i18n section', () => {
    const elsewhere = at(TEMPLATE, 'Hello, {');
    const alone = at(TEMPLATE, 'i18n="', join(tmpdir(), 'xd-no-project-here', 'home.xd.component.html'));

    expect(defineI18nElement(elsewhere.element, elsewhere.context)).toBeUndefined();
    expect(defineI18nElement(alone.element, alone.context)).toBeUndefined();
  });
});
