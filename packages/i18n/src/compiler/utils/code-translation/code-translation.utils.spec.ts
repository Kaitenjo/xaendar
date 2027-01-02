import { describe, expect, it } from 'vitest';
import type { CodeMessageSite } from '../../types/code-message-site.type';
import { parseMessage } from '../message-parser/message-parser.utils';
import { writeCodeTranslation } from './code-translation.utils';

/**
 * A message of code with interpolations of the given placeholder names, written `e0`, `e1`… in the code.
 */
const site = (...names: string[]): CodeMessageSite => ({
  message: { id: 'a', kind: 'code', text: '', explicitId: true, placeholders: [], span: { start: 0, end: 0 } },
  span: { start: 0, end: 0 },
  expressions: names.map((name, index) => ({ name, source: `e${index}` })),
  startsStatement: false
});
const write = (names: string[], translation: string) => writeCodeTranslation(site(...names), parseMessage(translation));

describe('writeCodeTranslation', () => {
  it('writes a template literal of the translation', () => {
    expect(write([], 'Ciao')).toBe('`Ciao`');
    expect(write(['a', 'b'], 'x {a} y {b}')).toBe('`x ${(e0) ?? \'\'} y ${(e1) ?? \'\'}`');
  });

  it('writes the expressions of the code as often as the translation names them when it names them in the order of the code', () => {
    expect(write(['a', 'b', 'a'], '{a} {b} {a}')).toBe('`${(e0) ?? \'\'} ${(e1) ?? \'\'} ${(e2) ?? \'\'}`');
  });

  it('writes an arrow function called with the expressions when the translation orders them otherwise, repeats or drops one', () => {
    expect(write(['a', 'b'], '{b} {a}')).toBe('((_0, _1) => `${_1 ?? \'\'} ${_0 ?? \'\'}`)(e0, e1)');
    expect(write(['a', 'b'], '{a} {a} {b}')).toBe('((_0, _1) => `${_0 ?? \'\'} ${_0 ?? \'\'} ${_1 ?? \'\'}`)(e0, e1)');
    expect(write(['a', 'b', 'a'], '{b} {a}')).toBe('((_0, _1, _2) => `${_1 ?? \'\'} ${_0 ?? \'\'}`)(e0, e1, e2)');
  });

  it('writes a list of expressions between parentheses, one argument', () => {
    const { expressions, ...rest } = site('a', 'b');

    expect(writeCodeTranslation({ ...rest, expressions: [{ name: 'a', source: 'x, y', isSequence: true }, expressions[1]] }, parseMessage('{b} {a}'))).toBe('((_0, _1) => `${_1 ?? \'\'} ${_0 ?? \'\'}`)((x, y), e1)');
  });

  it('writes the call of a plural with the forms of the translation', () => {
    expect(writeCodeTranslation({ ...site('n', 'a'), callee: 'i18n.msgPlural' }, parseMessage('{n, plural, =1.0 {`} few {{a}: {n}} other {{n}}}'))).toBe('((_0, _1) => i18n.msgPlural(_0, { 1: `\\``, few: `${_1 ?? \'\'}: ${_0 ?? \'\'}`, other: `${_0 ?? \'\'}` }))(e0, e1)');
  });

  it('writes the characters of a text a template literal cannot hold as they are escaped', () => {
    expect(write([], 'a`b\\\\c $\\{d\\} $e \r')).toBe('`a\\`b\\\\c \\${d} $e \\r`');
  });
});
