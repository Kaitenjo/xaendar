import { describe, expect, it } from 'vitest';
import type { I18nMessage } from '../../types/i18n-message.type';
import { checkTranslation } from '../translation/translation.utils';
import { findPseudoTranslation, toPseudoMessage } from './pseudo.utils';

describe('toPseudoMessage', () => {
  it.each([
    ['a text', 'Save changes', '[Šàvé çhàñĝéš~~~~]'],
    ['a placeholder', 'Hello, {user_name}!', '[Héllö, {user_name}!~~~]'],
    ['the elements', 'Read <1>the <2>terms</2></1><3/>', '[Ŕéàd <1>thé <2>téŕmš</2></1><3/>~~~~]'],
    ['the escapes', 'a \\{b\\} \\< \\\\', '[à \\{b\\} \\< \\\\~~~]'],
    ['each form of a plural', '{count, plural, =0 {None} one {One item} other {{count} items}}', '{count, plural, =0 {[Ñöñé~~]} one {[Öñé îtém~~~]} other {[{count} îtémš~~]}}'],
    ['each form of a select', '{role, select, admin {All} other {{name}}}', '{role, select, admin {[Àll~]} other {{name}}}'],
    ['placeholders alone', '{a} <1>{b}</1>', '{a} <1>{b}</1>'],
    ['the whitespace of a <pre>', 'Tea   1\nRice  2', '[Téà   1\nŔîçé  2~~~~~]']
  ])('keeps %s', (_, text, pseudo) => {
    expect(toPseudoMessage(text)).toBe(pseudo);
    expect(checkTranslation(text, pseudo)).toEqual([]);
  });
});

describe('findPseudoTranslation', () => {
  const attribute = (name: string, text: string): I18nMessage => ({ id: 'a', kind: 'attribute', attribute: name, text, explicitId: true, placeholders: [], span: { start: 0, end: 1 } });

  it('leaves the addresses as they are', () => {
    expect(findPseudoTranslation(attribute('HREF', '/terms'), 'a')).toBeUndefined();
    expect(findPseudoTranslation(attribute('src', '/map'), 'IFRAME')).toBeUndefined();
    expect(findPseudoTranslation(attribute('title', 'Close'), 'button')).toBe('[Çlöšé~~]');
  });
});
