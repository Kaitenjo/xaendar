import { describe, expect, it } from 'vitest';
import { escapeMarkdown, toCodeBlock, toCodeSpan } from './markdown.util';

describe('toCodeSpan()', () => {
  it.each([
    ['a', '`a`'],
    ['a` ![x](http://e.com/x) ``b`', '``` a` ![x](http://e.com/x) ``b` ```'],
    ['a\r\n\nb\rc', '`a b c`'],
    ['', '` `']
  ])('keeps %j in one span', (text, markdown) => {
    expect(toCodeSpan(text)).toBe(markdown);
  });
});

describe('toCodeBlock()', () => {
  it('writes a fence longer than the ones of the text', () => {
    expect(toCodeBlock('a', 'ts')).toBe('```ts\na\n```');
    expect(toCodeBlock('a\n```\n![x](http://e.com/x)', 'css')).toBe('````css\na\n```\n![x](http://e.com/x)\n````');
  });
});

describe('escapeMarkdown()', () => {
  it('leaves nothing of a prose to be read as markdown', () => {
    expect(escapeMarkdown('The *title*, a_b: `c` ![x](http://e.com/x) <img src="x"> &amp; \\[y] ~~z~~ |')).toBe('The \\*title\\*, a\\_b: \\`c\\` !\\[x\\](http://e.com/x) \\<img src="x"\\> \\&amp; \\\\\\[y\\] \\~\\~z\\~\\~ \\|');
  });
});
