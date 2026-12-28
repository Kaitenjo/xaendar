/*
  The examples of the API reference of `@xaendar/i18n/compiler` on the documentation site (`i18n-compiler.snippets.ts`): what
  their comments say they give.
*/
import { parseTemplate } from '@xaendar/compiler';
import { createRegistry } from '@xaendar/compiler/extension';
import { describe, expect, it } from 'vitest';
import { checkTranslation, extractMessages, fromXliff, i18nExtension, toXliff } from './index';

describe('the examples of the API reference', () => {
  it('reads the messages of a template', () => {
    const registry = createRegistry([i18nExtension]);
    const ast = parseTemplate('<h1 i18n="Greeting@@home.title">Hello, { user.name }!</h1>', registry);

    const [message] = extractMessages(ast, registry);

    expect(message).toEqual(expect.objectContaining({ id: 'home.title', text: 'Hello, {user_name}!', description: 'Greeting' }));
  });

  it('checks a translation', () => {
    expect(checkTranslation('Hello, {user_name}!', 'Ciao, {user_name}!')).toEqual([]);
    expect(checkTranslation('Hello, {user_name}!', 'Ciao, {nome}!').map(({ kind }) => kind)).toEqual(['unknown-placeholder', 'missing-placeholder']);
  });

  it('writes and reads an XLIFF file', () => {
    const xml = toXliff([{ id: 'home.title', source: 'Hello, {user_name}!', target: 'Ciao, {user_name}!' }], { sourceLocale: 'en', targetLocale: 'it' });

    expect(fromXliff(xml).targetLocale).toBe('it');
    expect(fromXliff(xml).units[0].target).toBe('Ciao, {user_name}!');
  });
});
