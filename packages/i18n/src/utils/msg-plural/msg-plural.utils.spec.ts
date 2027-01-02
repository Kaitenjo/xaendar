import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => (await import('@xaendar/signals')).loadSignals());

import type { PluralForms } from '../../types/plural-forms.type';
import { setLocale } from '../locale/locale.utils';
import { msgPlural } from './msg-plural.utils';

/**
 * The text of a number of files.
 */
const files = (count: number | null | undefined): string => msgPlural(count, { 0: 'No files', one: `${count} file`, few: `${count} few`, 1.5: 'One and a half', other: `${count} files` });

describe('msgPlural', () => {
  beforeEach(() => setLocale('en'));
  afterEach(() => setLocale(undefined));

  it('gives the form of the number itself, else the one of its category, else other', () => {
    expect([0, 1, 1.5, 3].map(files)).toEqual(['No files', '1 file', 'One and a half', '3 files']);
  });

  it('reads the category in the locale of the application', async () => {
    await setLocale('ru');

    expect([1, 3, 5, 21].map(files)).toEqual(['1 file', '3 few', '5 files', '21 file']);
  });

  it('gives nothing for a value not loaded yet', () => {
    expect([null, undefined].map(files)).toEqual(['', '']);
  });

  it('gives an empty form as it is, and reads no option', () => {
    expect(msgPlural(1, { one: '', other: 'x' }, { id: 'a', meaning: 'b', description: 'c' })).toBe('');
  });

  it('asks for the form other, and for the categories by their names', () => {
    // @ts-expect-error no other
    const missing: PluralForms = { one: 'x' };
    // @ts-expect-error a category that does not exist
    const unknown: PluralForms = { others: 'x', other: 'y' };

    expect([missing, unknown]).toHaveLength(2);
  });
});
