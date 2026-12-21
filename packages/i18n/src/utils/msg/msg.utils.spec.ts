import { describe, expect, it } from 'vitest';
import { msg } from './msg.utils';

// No signals are loaded here: msg reads none, whatever the locale is
describe('msg', () => {
  describe('as a tag', () => {
    it('is the text of the template literal, the values written in', () => {
      const name = 'Ann';

      expect(msg`Hello, ${name}!`).toBe('Hello, Ann!');
      expect(msg`Plain`).toBe('Plain');
      expect(msg``).toBe('');
    });

    it('writes any value as String does, and null and undefined as nothing', () => {
      expect(msg`${1} ${true} ${null}|${undefined}| ${[1, 2]} ${{ toString: () => 'obj' }} ${0} ${NaN} ${''}.`).toBe('1 true || 1,2 obj 0 NaN .');
    });

    it('keeps the text exactly as written, whitespace, line breaks and the characters of a catalog included', () => {
      expect(msg`  a\n\tb {x} <y> \\ ${1}  `).toBe('  a\n\tb {x} <y> \\ 1  ');
      expect(msg`line one
  line two`).toBe('line one\n  line two');
    });

    it('writes the raw text of one with an escape the language does not read', () => {
      expect(msg`\unicode ${1}`).toBe('\\unicode 1');
    });
  });

  describe('with options', () => {
    it('gives a tag writing the text as the plain one does, the options changing nothing at runtime', () => {
      const name = 'Ann';
      const tag = msg({ id: 'greeting', meaning: 'header', description: 'shown after login' });

      expect(typeof tag).toBe('function');
      expect(tag`Hello, ${name}!`).toBe('Hello, Ann!');
      expect(msg({})`Hi ${null}`).toBe('Hi ');
      expect(msg({ id: 'a' })`Hello, ${name}!`).toBe(msg`Hello, ${name}!`);
    });
  });
});
