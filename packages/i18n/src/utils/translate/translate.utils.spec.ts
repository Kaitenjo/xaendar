import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CompiledCatalog } from '../../types/compiled-catalog.type';

beforeAll(() => loadSignals());

/**
 * Loads the helpers anew, with a catalog in the locale of the application.
 */
async function load(catalog?: CompiledCatalog): Promise<typeof import('./translate.utils')> {
  vi.resetModules();
  const { LOADED_CATALOGS } = await import('../loaded-catalogs/loaded-catalogs.utils');
  const { chooseLocale } = await import('../locale/locale.utils');
  if (catalog) {
    LOADED_CATALOGS.set('it', catalog);
  }

  chooseLocale('it');
  return import('./translate.utils');
}

describe.each(['_translate', '_translateExact'] as const)('%s', helper => {
  it('gives the translation of the catalog of the locale', async () => {
    const translate = (await load({ hello: 'Ciao', empty: '' }))[helper];

    expect(translate('hello', 'Hello')).toBe('Ciao');
    expect(translate('empty', 'Hello')).toBe('');
  });

  it('gives the source for a message the catalog lacks, or a locale without a catalog', async () => {
    expect((await load({}))[helper]('hello', 'Hello')).toBe('Hello');
    expect((await load())[helper]('hello', 'Hello')).toBe('Hello');
    expect((await load())[helper]('hello', ['Hello, ', ['name'], '!'], ['Ann'])).toBe('Hello, Ann!');
  });

  it('writes the values where the translation puts their placeholders: moved, repeated or left out', async () => {
    const source = ['From ', ['from'], ' to ', ['to']] as const;
    const translate = (await load({
      moved: ['A ', ['to'], ' da ', ['from']],
      repeated: [['from'], ', ', ['from'], ' e ', ['to']],
      dropped: ['A ', ['to']],
      text: 'Un viaggio'
    }))[helper];

    expect(translate('moved', source, ['Rome', 'Oslo'])).toBe('A Oslo da Rome');
    expect(translate('repeated', source, ['Rome', 'Oslo'])).toBe('Rome, Rome e Oslo');
    expect(translate('dropped', source, ['Rome', 'Oslo'])).toBe('A Oslo');
    expect(translate('text', source, ['Rome', 'Oslo'])).toBe('Un viaggio');
  });

  it('gives each of two interpolations written alike its own value, in the order of the source, else the first', async () => {
    const source = [['next'], ', ', ['next'], ' and ', ['last']] as const;
    const translate = (await load({ same: [['next'], '; ', ['next'], '; ', ['last']], moved: [['last'], ', ', ['next'], ', ', ['next']] }))[helper];

    expect(translate('same', source, [1, 2, 3])).toBe('1; 2; 3');
    expect(translate('moved', source, [1, 2, 3])).toBe('3, 1, 1');
  });

  it('writes the values as msg does: null and undefined as an empty text, the others as String gives', async () => {
    const translate = (await load())[helper];
    const source = [['a'], '|', ['b'], '|', ['c'], '|', ['d'], '|', ['e']] as const;

    expect(translate('values', source, [null, undefined, 0, Symbol('x'), { valueOf: () => 1, toString: () => 'text' }])).toBe('||0|Symbol(x)|text');
  });

  it('writes an empty text for a placeholder the code does not have, as in a catalog newer than the bundle', async () => {
    const translate = (await load({ hello: ['Ciao, ', ['name'], '!'] }))[helper];

    expect(translate('hello', 'Hello!')).toBe('Ciao, !');
  });

  it('follows the locale, reading the signal once', async () => {
    const translate = (await load({ hello: 'Ciao' }))[helper];
    const { chooseLocale } = await import('../locale/locale.utils');
    const { computed } = await import('@xaendar/core/signals');
    const { NODE } = await import('../../../../core/src/signals/node/node.symbol');
    const text = computed(() => translate('hello', 'Hello'));

    expect(text()).toBe('Ciao');
    expect(Signal.subtle.introspectSources((text as unknown as (key: symbol) => Signal.Computed<string>)(NODE))).toHaveLength(1);
    chooseLocale('en');
    expect(text()).toBe('Hello');
  });
});

describe('the whitespace of a translation', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is the one of a template for _translate, the one of the catalog for _translateExact', async () => {
    const { _translate, _translateExact } = await load({ 'hello': 'Ciao a tutti', 'hello=': ' Ciao\na  tutti ' });

    expect(_translate('hello', 'Hello')).toBe('Ciao a tutti');
    expect(_translateExact('hello', 'Hello')).toBe(' Ciao\na  tutti ');
  });
});
