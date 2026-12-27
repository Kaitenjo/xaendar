import { describe, expect, it, vi } from 'vitest';
import { digest } from '../digest/digest.utils';
import { getMessageName, nameMessages } from './message-names.utils';

vi.mock(import('../digest/digest.utils'), async importOriginal => {
  const { digest: original } = await importOriginal();
  return { digest: vi.fn(original) };
});

describe('nameMessages', () => {
  it('names the messages some language translates, whatever the order of the catalogs', () => {
    const names = nameMessages({ it: { 'home.title': 'Ciao', later: '' }, fr: { 'home.text': 'Bonjour', 'home.title': 'Salut' } });

    expect(Object.keys(names)).toEqual(['home.text', 'home.title']);
    expect(Object.values(names)).toEqual([expect.stringMatching(/^[0-9a-z]{3}$/), expect.stringMatching(/^[0-9a-z]{3}$/)]);
    expect(nameMessages({ fr: { 'home.title': 'Salut' }, it: { 'home.text': 'Ciao' } })).toEqual(names);
    expect(nameMessages({})).toEqual({});
  });

  it('gives every message a name of its own, short for nearly all of them', () => {
    const ids = Array.from({ length: 5000 }, (_, i) => digest(`message ${i}`));
    const names = Object.values(nameMessages({ it: Object.fromEntries(ids.map(id => [id, 'x'])) }));

    expect(new Set(names).size).toBe(5000);
    expect(names.filter(name => name.length === 3).length).toBeGreaterThan(4500);
  });

  it('tells apart the messages whose digests are alike', () => {
    vi.mocked(digest).mockReturnValueOnce('4321').mockReturnValueOnce('54321').mockReturnValueOnce('4321').mockReturnValueOnce('4321');

    expect(nameMessages({ it: { a: 'a', b: 'b', c: 'c', d: 'd' } })).toEqual({ a: '123', b: '1234', c: '1234.', d: '1234..' });
  });

  it('names a message whose id is a property of every object', () => {
    const names = nameMessages({ it: JSON.parse('{ "__proto__": "x" }') as Record<string, string> });

    expect(Object.keys(names)).toEqual(['__proto__']);
    expect(getMessageName('__proto__', names)).toHaveLength(3);
    expect(getMessageName('constructor', names)).toBe('');
  });
});

describe('getMessageName', () => {
  it('is the id in a build without names, and empty for a message no language translates', () => {
    expect(getMessageName('home.title', undefined)).toBe('home.title');
    expect(getMessageName('home.title', { 'home.title': 'k3f' })).toBe('k3f');
    expect(getMessageName('home.text', { 'home.title': 'k3f' })).toBe('');
  });
});
