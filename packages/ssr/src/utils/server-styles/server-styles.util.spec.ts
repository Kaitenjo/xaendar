import { describe, expect, it, vi } from 'vitest';
import type { ServerOutput } from '../../types/server-output.type';
import type { ServerStyles } from '../../types/server-styles.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadSignals();
  loadServerDom();
});

const { addStyleRule, writeShadowStyles, writeStyleElement } = await import('./server-styles.util');

/**
 * The rule of an element, by its index.
 */
const rule = (index: number, block: string) => `:is([data-xd-style="${index}"],#a#b#c#d#e){${block}}`;

/**
 * The block of declarations a rule keeps of the text of a `style` attribute, `undefined` when it keeps none.
 */
function blockOf(text: string): string | undefined {
  const styles: ServerStyles = { blocks: null };
  return addStyleRule(styles, text) === undefined ? undefined : styles.blocks!.keys().next().value;
}

describe('server styles', () => {
  describe('addStyleRule', () => {
    it('adds a rule per block of declarations, the elements with the same declarations sharing it', () => {
      const styles: ServerStyles = { blocks: null };

      expect(addStyleRule(styles, 'color: red')).toBe(0);
      expect(addStyleRule(styles, 'width: 4px; --accent: blue !important')).toBe(1);
      expect(addStyleRule(styles, 'color:red;')).toBe(0);
      expect(Array.from(styles.blocks!)).toEqual([['color: red;', 0], ['width: 4px; --accent: blue !important;', 1]]);
    });

    it('adds no rule for a style without declarations', () => {
      const styles: ServerStyles = { blocks: null };

      expect(addStyleRule(styles, '')).toBeUndefined();
      expect(addStyleRule(styles, 'color: {red}')).toBeUndefined();
      expect(styles.blocks).toBeNull();
    });

    it('keeps the values staying inside their declaration, with their strings, functions, brackets and escapes', () => {
      expect(blockOf('background: url(a;b) no-repeat; --f: f(a;b); content: "a;b/*" \'c\'; grid-area: [a] 1 / [b] 2; font-family: A\\ B; quotes: "\\"" "\\""; -webkit-x: 1; --Mixed_case-1: x')).toBe(
        'background: url(a;b) no-repeat; --f: f(a;b); content: "a;b/*" \'c\'; grid-area: [a] 1 / [b] 2; font-family: A\\ B; quotes: "\\"" "\\""; -webkit-x: 1; --Mixed_case-1: x;'
      );
    });

    it('leaves out a declaration whose name is no property', () => {
      expect(blockOf('}p; color: blue')).toBe('color: blue;');
      // The { opens a block taking in the rest of the text, as CSS reads it
      expect(blockOf('}p{color: red; color: blue')).toBeUndefined();
      expect(blockOf('9x: 1; a b: 2; --: 3')).toBeUndefined();
    });

    it('leaves out a value that could end the block of its rule, or take in what follows it', () => {
      const values = [
        'red} p {color: blue',
        'red{',
        '"open',
        '\'open',
        '"a\nb"',
        'url(a',
        'var(--x]',
        'a)',
        'a]',
        '[a',
        'red\\',
        'red\\\n'
      ];
      for (let i = 0; i < values.length; i++) {
        expect(blockOf(`color: ${values[i]}`), values[i]).toBeUndefined();
      }

      expect(blockOf('color: red}; width: 1px')).toBe('width: 1px;');
      // An escaped quote opens no string, as CSS reads it: the ; ends the value
      expect(blockOf('color: a\\"; b"')).toBe('color: a\\";');
    });

    it('drops the comments of the declarations, one left open with the rest of the text', () => {
      expect(blockOf('color: red; /* note */ background: blue /* a; b */ !important; width: 1px /* open; height: 2px')).toBe('color: red; background: blue !important; width: 1px;');
    });

    it('keeps the declarations of a property declared twice, in their order, for the browser to apply the one it reads', () => {
      expect(blockOf('height: 100vh; height: 100dvh; color: red !important; color: blue')).toBe('height: 100vh; height: 100dvh; color: red !important; color: blue;');
    });

    it('leaves out a value holding a brace, in a string too, which a browser could read as the end of the rule or a rule nested into it', () => {
      const values = ['hover { background: red }', '{ a: b }', 'a{b}', 'url({)', '\u00D7url({)', '"{}"', '<!--url(a")}*{color:red}")'];
      for (let i = 0; i < values.length; i++) {
        expect(blockOf(`a: ${values[i]}`), values[i]).toBeUndefined();
      }

      expect(blockOf('content: "{}"; background: url(a.png)')).toBe('background: url(a.png);');
      expect(blockOf('a: url([/*)')).toBe('a: url([/*);');
    });

    it('leaves out a URL without quotes holding what makes CSS end it at its first parenthesis, which opens no string there', () => {
      const values = [
        'url(a\'b);}*{color:red}x{y:\'z)',
        'url(a"b);}*{color:red}x{y:"z)',
        'URL(a\'b);}*{color:red}x{y:\'z)',
        '\\75 rl(a\'b);}*{color:red}x{y:\'z)',
        '\\000075rl(a\'b);}*{color:red}x{y:\'z)',
        '\\75\r\nrl(a\'b);}*{color:red}x{y:\'z)',
        'u\\72l(a\'b);}*{color:red}x{y:\'z)',
        'u\\rl(a\'b);}*{color:red}x{y:\'z)',
        'url(a(b))',
        'url(a b)',
        'url(a\u0001b)',
        'url(a\\\nb)',
        'url(a',
        'url(   '
      ];
      for (let i = 0; i < values.length; i++) {
        expect(blockOf(`background: ${values[i]}`), values[i]).toBeUndefined();
      }
    });

    it('reads url after # or @ as the name of a hash or an at-keyword, whose ( opens a block where comments and strings count', () => {
      const values = ['#url({)', '#\\75rl(/*)', '@\\000075rl(/*)', '#url("a)'];
      for (let i = 0; i < values.length; i++) {
        expect(blockOf(`color: ${values[i]}`), values[i]).toBeUndefined();
      }

      // The comment is dropped, its quote with it
      expect(blockOf('color: #url(/*)"*/);}*{background:red}"')).toBe('color: #url( );');
      expect(blockOf('color: @url(/*)"*/)')).toBe('color: @url( );');

      expect(blockOf('background: # url(a)')).toBe('background: # url(a);');
    });

    it('ends a name at a character outside ASCII CSS Syntax does not count in names, whose url( then opens a URL', () => {
      const values = ['\u00D7url(a"b);}*{background:red}")', '\u00F7url(a\'b);}*{background:red}\')', '\u00A0url(a"b);}x{y:"z)', '\u2028url(a"b)"'];
      for (let i = 0; i < values.length; i++) {
        expect(blockOf(`color: ${values[i]}`), values[i]).toBeUndefined();
      }

      expect(blockOf('background: \u00D7url(a.png)')).toBe('background: \u00D7url(a.png);');
      expect(blockOf('--x: \u00E9url(a \'b\') \u00B7url(\'c\') \uD83D\uDE00url(\'d\') \u4E2Durl(\'e\')')).toBe('--x: \u00E9url(a \'b\') \u00B7url(\'c\') \uD83D\uDE00url(\'d\') \u4E2Durl(\'e\');');
    });

    it('keeps the URLs CSS reads as written, with or without quotes, and the functions whose name is not url', () => {
      expect(blockOf('background: url( a\\(b\\).png ) , url( "a\'b.png" ), image-set("a.png" 1x, \'b.png\' 2x), myurl(a \'b\'), -url(\'b\'), url(\'c\')')).toBe(
        'background: url( a\\(b\\).png ) , url( "a\'b.png" ), image-set("a.png" 1x, \'b.png\' 2x), myurl(a \'b\'), -url(\'b\'), url(\'c\');'
      );
    });

    it('reads a name ending with url after an escape of the code of no character as another function, as CSS does', () => {
      const values = ['\\0 url(a \'b\')', '\\110000 url(a \'b\')', '\\d800 url(a \'b\')'];
      for (let i = 0; i < values.length; i++) {
        expect(blockOf(`background: ${values[i]}`), values[i]).toBe(`background: ${values[i]};`);
      }
    });

    it('keeps a slash that opens no comment', () => {
      expect(blockOf('grid-row: 1 / 3')).toBe('grid-row: 1 / 3;');
    });
  });

  describe('writeStyleElement', () => {
    it('writes the rules of a tree into a <style> with the nonce, escaped, and the end of the element neutralized', () => {
      const styles: ServerStyles = { blocks: null };
      addStyleRule(styles, 'color: red');
      addStyleRule(styles, 'content: "</style>"');

      expect(writeStyleElement(styles, 'a"b')).toBe(`<style data-xd-style="" nonce="a&quot;b">${rule(0, 'color: red;')}${rule(1, 'content: "<\\/style>";')}</style>`);
      expect(writeStyleElement(styles, undefined).startsWith('<style data-xd-style="">')).toBe(true);
    });

    it('writes nothing for a tree without inline styles', () => {
      expect(writeStyleElement({ blocks: null }, 'n')).toBe('');
      expect(writeStyleElement({ blocks: new Map() }, 'n')).toBe('');
    });
  });

  describe('writeShadowStyles', () => {
    it('writes the <style> at once when no part of the content is pending', () => {
      const styles: ServerStyles = { blocks: null };
      addStyleRule(styles, 'color: red');

      expect(writeShadowStyles(['<p data-xd-style="0"></p>'], 0, styles, undefined)).toBe(`<style data-xd-style="">${rule(0, 'color: red;')}</style>`);
    });

    it('waits for no part written before the content', () => {
      const before = new Promise<ServerOutput>(() => undefined);

      expect(writeShadowStyles([before, '', '<p></p>'], 2, { blocks: null }, undefined)).toBe('');
    });

    it('writes the promise of the <style> while a part is pending, with the rules its parts add, nested ones included', async () => {
      const styles: ServerStyles = { blocks: null };
      let resolveInner!: (output: ServerOutput) => void;
      const inner = new Promise<ServerOutput>(resolve => resolveInner = resolve);
      const content: ServerOutput = ['<i></i>', Promise.resolve(['<b></b>', inner])];

      const written = writeShadowStyles(content, 0, styles, 'n') as Promise<ServerOutput>;
      addStyleRule(styles, 'gap: 1px');
      await Promise.resolve();
      addStyleRule(styles, 'color: red');
      resolveInner(['<u data-xd-style="1"></u>']);

      expect(await written).toEqual([`<style data-xd-style="" nonce="n">${rule(0, 'gap: 1px;')}${rule(1, 'color: red;')}</style>`]);
    });

    it('rejects the promise of the <style> with a part rejected while an earlier one is pending, leaving no rejection unhandled', async () => {
      const pending = Promise.withResolvers<ServerOutput>();

      await expect(writeShadowStyles([pending.promise, Promise.reject(new Error('failed'))], 0, { blocks: null }, undefined)).rejects.toThrow('failed');
      pending.resolve([]);
    });
  });
});
