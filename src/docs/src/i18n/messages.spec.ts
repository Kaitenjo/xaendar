import { describe, expect, it } from 'vitest';
import { translate } from '../core/i18n/i18n.utils';
import en from './en.json';
import it_ from './it.json';

/**
 * Lists the keys of every text of a language.
 *
 * @param node - The texts, or a group of them.
 * @param prefix - The key of the group.
 * @returns The dot-separated keys of the texts.
 */
function keysOf(node: unknown, prefix = ''): string[] {
  if (node === null || typeof node !== 'object') {
    return [prefix];
  }
  return Object.entries(node).flatMap(([key, value]) => keysOf(value, prefix ? `${prefix}.${key}` : key));
}

/**
 * The templates of the site, by path.
 */
const templates = import.meta.glob<string>('../**/*.xd.component.html', { query: '?raw', import: 'default', eager: true });

/**
 * The keys the templates use, by how they use them: the texts rendered as HTML by `@@htmlTranslation`, the texts
 * written as text, interpolated with `t(i18n.translations(), '…')` or read as a property of `i18n.translations()` in an
 * interpolation or a binding, and the groups of texts indexed by an expression (`i18n.translations().nav.sections[key]`).
 */
const used = { html: new Array<string>(), text: new Array<string>(), groups: new Array<string>() };
for (const source of Object.values(templates)) {
  for (const [, key] of source.matchAll(/@@htmlTranslation\(key="([^"]+)"\)/g)) {
    used.html.push(key!);
  }
  for (const [, key] of source.matchAll(/\bt\(i18n\.translations\(\), '([^']+)'\)/g)) {
    used.text.push(key!);
  }
  for (const [, key, index] of source.matchAll(/\bi18n\.translations\(\)\.([\w.]+)(\[)?/g)) {
    (index ? used.groups : used.text).push(key!);
  }
}

/**
 * Reads a group of texts by its key.
 *
 * @param messages - The texts of a language.
 * @param key - The dot-separated path of the group.
 * @returns The group, `undefined` when no group has that key.
 */
function groupOf(messages: unknown, key: string): object | undefined {
  const value = key.split('.').reduce<unknown>((node, segment) => node !== null && typeof node === 'object' ? Reflect.get(node, segment) : undefined, messages);
  return value !== null && typeof value === 'object' ? value : undefined;
}

describe('messages', () => {
  it('gives every language the same texts', () => {
    expect(keysOf(it_)).toEqual(keysOf(en));
  });

  it('has no empty text', () => {
    for (const messages of [en, it_]) {
      for (const key of keysOf(messages)) {
        expect(typeof translate(messages, key) === 'string' && translate(messages, key).trim(), key).toBeTruthy();
      }
    }
  });

  it('has a text for every key used by the templates', () => {
    const keys = [...used.html, ...used.text];

    expect(used.html.length).toBeGreaterThan(0);
    expect(used.text.length).toBeGreaterThan(0);
    expect(used.groups.length).toBeGreaterThan(0);
    for (const messages of [en, it_]) {
      expect(keys.filter(key => translate(messages, key) === key)).toEqual([]);
      expect(used.groups.filter(key => !groupOf(messages, key))).toEqual([]);
    }
  });

  // An interpolation only creates text nodes, and a binding writes the text of an attribute: markup and entities would
  // show as they are written
  it('writes as text no text holding markup or entities', () => {
    for (const messages of [en, it_]) {
      expect(used.text.filter(key => /<\/[a-z]|&(?:[a-z]+|#\d+|#x[\da-f]+);/i.test(translate(messages, key)))).toEqual([]);
    }
  });

  it('links every page in its own language', () => {
    expect(JSON.stringify(en.pages)).toContain('href=\\"/en/');
    expect(JSON.stringify(en.pages)).not.toContain('href=\\"/it');
    expect(JSON.stringify(it_.pages)).toContain('href=\\"/it/');
    expect(JSON.stringify(it_.pages)).not.toContain('href=\\"/en');
  });
});
