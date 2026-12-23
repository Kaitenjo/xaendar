import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => (await import('@xaendar/signals')).loadSignals());

const { startI18n } = await import('../start-i18n/start-i18n.utils');
const { setLocale } = await import('../locale/locale.utils');
const { _choiceParts, _contentParts, _messageParts, _partText } = await import('./message-parts.utils');

const SOURCE = '["Open ",[1,["the ",[2,"file"]]]," of ",["name"]," ",[3]]';
const ITEMS = '[["count",0,{"=0":"","one":"one","other":[["count"]," ",[1,"items"]]}]]';

beforeAll(() => startI18n({
  sourceLocale: 'en',
  locales: { it: () => Promise.resolve({ default: { open: [['name'], ': ', [3], [1, 'apri']] } }) }
}, { locale: 'en' }));

afterEach(() => setLocale('en'));

describe('the parts of a message', () => {
  it('are the texts by position, the interpolations by name and the elements by number, in the order of the locale', async () => {
    expect(_messageParts('open', SOURCE)).toEqual([
      { key: -1, content: 'Open ' },
      { key: 1, content: ['the ', [2, 'file']] },
      { key: -3, content: ' of ' },
      { key: 'name', content: '' },
      { key: -5, content: ' ' },
      { key: 3, content: '' }
    ]);

    await setLocale('it');
    expect(_messageParts('open', SOURCE).map(({ key }) => key)).toEqual(['name', -2, 3, 1]);
    expect(_messageParts('missing', SOURCE).map(({ key }) => key)).toEqual([-1, 1, -3, 'name', -5, 3]);
  });

  it('are the same objects at each reading, as the @for rendering them needs', async () => {
    const source = _messageParts('open', SOURCE);
    expect(_messageParts('open', SOURCE)).toBe(source);
    expect(_contentParts(source[1])).toBe(_contentParts(source[1]));
    expect(_choiceParts('items', ITEMS, 1)).toBe(_choiceParts('items', ITEMS, 1));
    expect(_choiceParts('items', ITEMS, null)).toBe(_choiceParts('items', ITEMS, undefined));

    await setLocale('it');
    const translated = _messageParts('open', SOURCE);
    expect(_messageParts('open', SOURCE)).toBe(translated);
    await setLocale('en');
    expect(_messageParts('open', SOURCE)).toBe(source);
  });

  it('of an element are the ones of what it holds', () => {
    expect(_contentParts(_messageParts('open', SOURCE)[1])).toEqual([{ key: -1, content: 'the ' }, { key: 2, content: 'file' }]);
  });

  it('of a plural or a select are the ones of the branch selected, none for an empty branch and for no value', () => {
    expect(_choiceParts('items', ITEMS, 1)).toEqual([{ key: -1, content: 'one' }]);
    expect(_choiceParts('items', ITEMS, 4)).toEqual([{ key: 'count', content: '' }, { key: -2, content: ' ' }, { key: 1, content: 'items' }]);
    expect(_choiceParts('items', ITEMS, 0)).toEqual([]);
    expect(_choiceParts('items', ITEMS, null)).toEqual([]);
  });
});

describe('_partText', () => {
  it('gives a text, or the text of an element with the values it writes', () => {
    expect(_partText({ key: -1, content: 'Open' })).toBe('Open');
    expect(_partText({ key: 1, content: ['a ', ['name'], ' ', ['none'], '!'] }, { name: () => 'Ada', none: () => undefined })).toBe('a Ada !');
  });

  it('gives the texts alone of an element the code has no place for', () => {
    expect(_partText({ key: 1, content: ['a ', [2, 'b'], ['name']] })).toBe('a ');
  });
});
