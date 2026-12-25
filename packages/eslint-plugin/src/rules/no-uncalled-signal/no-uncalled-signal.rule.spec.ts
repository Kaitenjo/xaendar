import { describe, expect, it } from 'vitest';
import { lint } from '../../testing/lint.testing';

/**
 * The signals the code of the specs reads.
 */
const PREAMBLE = 'const count = signal(1), maybe = count as Writable<number> | undefined; let text = \'\'; ';

/**
 * Gives the code the rule reports.
 *
 * @param code - The code linted.
 * @returns The pieces of code, in order.
 */
const report = (code: string): readonly string[] => lint('no-uncalled-signal', code).messages.map(([text]) => text);

describe('no-uncalled-signal', () => {
  it.each([
    ['`${count}`;', '`${count()}`;'],
    ['text = count + text;', 'text = count() + text;'],
    ['text = text + count!;', 'text = text + count!();'],
    ['text += count;', 'text += count();'],
    ['String(count);', 'String(count());'],
    ['JSON.stringify(count);', 'JSON.stringify(count());'],
    ['if (count) { /**/ }', 'if (count()) { /**/ }'],
    ['while (count) { /**/ }', 'while (count()) { /**/ }'],
    ['do { /**/ } while (count);', 'do { /**/ } while (count());'],
    ['for (; count;) { /**/ }', 'for (; count();) { /**/ }'],
    ['text = count ? \'a\' : \'b\';', 'text = count() ? \'a\' : \'b\';'],
    ['!count;', '!count();'],
    ['count && text;', 'count() && text;'],
    ['`${maybe}`;', '`${maybe}`;'],
    ['`${text ? count : count}`;', '`${text ? count : count}`;']
  ])('reports %s, fixed when one call is enough', (code, fixed) => {
    const result = lint('no-uncalled-signal', PREAMBLE + code);
    expect(result.messages).toHaveLength(1);
    expect(result.fixed).toBe(PREAMBLE + fixed);
  });

  it.each<[code: string, reported: readonly string[]]>([
    ['`${count()}`;', []],
    ['if (maybe) { /**/ }', []],
    ['for (;;) { break; }', []],
    ['maybe ?? count;', []],
    ['String.raw`${count}`;', []],
    ['String();', []],
    ['computed(count);', []],
    ['text = text + \'a\';', []]
  ])('leaves out what is read, and what takes the signal itself: %s', (code, reported) => {
    expect(report(PREAMBLE + code)).toEqual(reported);
  });

  it('says nothing of a condition when the types do not tell what may be missing', () => {
    expect(lint('no-uncalled-signal', `${PREAMBLE}if (count) { text = \`\${count}\`; }`, { strictNullChecks: false }).messages.map(([text]) => text)).toEqual(['count']);
  });
});
