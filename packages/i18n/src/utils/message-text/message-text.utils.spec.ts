import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => (await import('@xaendar/signals')).loadSignals());

const { startI18n } = await import('../start-i18n/start-i18n.utils');
const { setLocale } = await import('../locale/locale.utils');
const { _messageText } = await import('./message-text.utils');

beforeAll(() => startI18n({
  sourceLocale: 'en',
  locales: { it: () => Promise.resolve({ default: { open: ['Apri ', [1, ['il ', [2, [['name']]]]], [3], '.'], short: 'Ciao' } }) }
}, { locale: 'en' }));

afterEach(() => setLocale('en'));

describe('_messageText', () => {
  it('gives the text of the code in the source locale and without a translation', async () => {
    expect(_messageText('open', 0, 'Open ')).toBe('Open ');
    expect(_messageText('open', 1, ['the ', ['name']], { name: () => 'x' })).toBe('the x');

    await setLocale('it');
    expect(_messageText('missing', 0, 'Open ')).toBe('Open ');
  });

  it('gives the text of the translation at its position, inside the elements and between them', async () => {
    await setLocale('it');

    const values = { name: () => 'file' };
    expect([0, 1, 2, 3, 4, 5, 6].map(position => _messageText('open', position, 'x', values))).toEqual(['Apri ', 'il ', 'file', '', '', '', '.']);
  });

  it('gives the text of the code for a position the translation has not', async () => {
    await setLocale('it');

    expect(_messageText('short', 1, 'here')).toBe('here');
  });
});
