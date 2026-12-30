import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { addInlineHashes, writeContentSecurityPolicy } from './content-security-policy.utils';

/**
 * The source allowing an inline element by the hash of its text.
 */
const sha = (text: string) => `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;

describe('content security policy', () => {
  describe('addInlineHashes', () => {
    it('adds the hashes of the inline scripts and of every style, shadow roots included, once each', () => {
      const html = '<style>p{}</style><x-a><template shadowrootmode="open"><style nonce="n">p{}</style><style data-xd-style="">b{}</style></template></x-a><script>run()</script><script type="module" src="/a.js"></script><SCRIPT>run()</SCRIPT >';

      expect(addInlineHashes('default-src \'self\'; script-src \'self\' \'unsafe-inline\'; style-src \'self\';', html)).toBe(
        `default-src 'self'; script-src 'self' 'unsafe-inline' ${sha('run()')}; style-src 'self' ${sha('p{}')} ${sha('b{}')}`
      );
    });

    it('adds a missing directive with the sources of default-src, or self', () => {
      const html = '<style>p{}</style><script>run()</script>';

      expect(addInlineHashes('DEFAULT-SRC https://a.test', html)).toBe(`DEFAULT-SRC https://a.test; script-src https://a.test ${sha('run()')}; style-src https://a.test ${sha('p{}')}`);
      expect(addInlineHashes('object-src \'none\'', html)).toBe(`object-src 'none'; script-src 'self' ${sha('run()')}; style-src 'self' ${sha('p{}')}`);
      expect(addInlineHashes('default-src', html)).toBe(`default-src; script-src 'self' ${sha('run()')}; style-src 'self' ${sha('p{}')}`);
    });

    it('adds the hashes to script-src-elem and style-src-elem too, which the browser reads for the elements in place of script-src and style-src', () => {
      const html = '<style>p{}</style><script>run()</script>';

      expect(addInlineHashes('default-src \'self\'; script-src-elem \'self\'; style-src-elem \'self\'', html)).toBe(
        `default-src 'self'; script-src-elem 'self' ${sha('run()')}; style-src-elem 'self' ${sha('p{}')}; script-src 'self' ${sha('run()')}; style-src 'self' ${sha('p{}')}`
      );
    });

    it('reads the elements as the parser does: whole tag names, attribute values holding any character, comments and raw text passed over', () => {
      const html = [
        '<style-guide>a{}</style-guide><script-loader>load()</script-loader><br/>',
        '<script data-x="a > b" type=module>run()</script>',
        '<script data-note="src=/a.js">note()</script>',
        "<script data-x='\"' defer async>quoted()</script>",
        '<!-- <script>commented()</script> --><!DOCTYPE html><?xml?></p>< stray',
        '<textarea><script>written()</script></textarea>',
        '<style\n  media=print/>c{}</STYLE/>',
        '<script =odd SRC = "/b.js"></script><script src=/c.js></script>'
      ].join('');

      expect(addInlineHashes('default-src \'self\'', html)).toBe(
        `default-src 'self'; script-src 'self' ${sha('run()')} ${sha('note()')} ${sha('quoted()')}; style-src 'self' ${sha('c{}')}`
      );
    });

    it('hashes the text of an element not closed up to the end of the page, and passes over a comment or a tag not closed', () => {
      expect(addInlineHashes('default-src \'self\'', '<p><style>p{}')).toBe(`default-src 'self'; style-src 'self' ${sha('p{}')}`);
      expect(addInlineHashes('default-src \'self\'', '<p><!-- <style>p{}</style>')).toBe('default-src \'self\'');
      expect(addInlineHashes('default-src \'self\'', '<p></p')).toBe('default-src \'self\'');
      expect(addInlineHashes('default-src \'self\'', '<style a="p{}</style>')).toBe('default-src \'self\'');
      expect(addInlineHashes('default-src \'self\'', '<style a=')).toBe('default-src \'self\'');
      expect(addInlineHashes('default-src \'self\'', '<style a')).toBe('default-src \'self\'');
      expect(addInlineHashes('default-src \'self\'', '<style>a{}</style>< p <> </ >')).toBe(`default-src 'self'; style-src 'self' ${sha('a{}')}`);
    });

    it('hashes the text the browser reads, each line break of Windows or a lone carriage return read as a line feed', () => {
      const html = '<style>\r\np{}\r</style><script>\r\nrun()\r\n</script>';

      expect(addInlineHashes('default-src \'self\'', html)).toBe(`default-src 'self'; script-src 'self' ${sha('\nrun()\n')}; style-src 'self' ${sha('\np{}\n')}`);
    });

    it('hashes the text the browser reads in the styles of an SVG saved as XML, and the elements after one closing itself', () => {
      expect(addInlineHashes("style-src 'self'", '<svg><title/><style><![CDATA[p > b {}]]></style></svg><style>p{}</style>')).toBe(addInlineHashes("style-src 'self'", '<style>p > b {}</style><style>p{}</style>'));
    });

    it('leaves the policy as it is for a page without inline elements', () => {
      expect(addInlineHashes('default-src \'self\'', '<script src="/a.js"></script><p></p>')).toBe('default-src \'self\'');
    });
  });

  describe('writeContentSecurityPolicy', () => {
    it('writes the policy first in the head, escaped', () => {
      expect(writeContentSecurityPolicy('<html><head lang="x"><title></title></head><body><style>p{}</style></body></html>', 'default-src "a" &')).toBe(
        `<html><head lang="x"><meta http-equiv="Content-Security-Policy" content="default-src &quot;a&quot; &amp;; style-src &quot;a&quot; &amp; ${sha('p{}')}"><title></title></head><body><style>p{}</style></body></html>`
      );
    });

    it('writes the policy after the head element only, never a tag named alike or a head in a comment', () => {
      expect(writeContentSecurityPolicy('<!-- <head> --><html><head-x></head-x><head data-a=">"></head></html>', 'default-src \'self\'')).toBe(
        '<!-- <head> --><html><head-x></head-x><head data-a=">"><meta http-equiv="Content-Security-Policy" content="default-src \'self\'"></head></html>'
      );
    });

    it('writes the policy after the html element or the doctype of a page without head, first in a page with neither', () => {
      const meta = '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'">';

      expect(writeContentSecurityPolicy('<!-- a --><!DOCTYPE html><html lang="en"><body></body></html>', 'default-src \'self\'')).toBe(`<!-- a --><!DOCTYPE html><html lang="en">${meta}<body></body></html>`);
      expect(writeContentSecurityPolicy('<!doctype html><body></body>', 'default-src \'self\'')).toBe(`<!doctype html>${meta}<body></body>`);
      expect(writeContentSecurityPolicy('<body></body>', 'default-src \'self\'')).toBe(`${meta}<body></body>`);
      expect(writeContentSecurityPolicy('<!-x><!doctype', 'default-src \'self\'')).toBe(`${meta}<!-x><!doctype`);
    });

    it('writes the policy after a meta charset heading the head, the page or what opens it, which the browser reads in the first 1024 bytes only', () => {
      const meta = '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'">';

      expect(writeContentSecurityPolicy('<html><head><meta charset="utf-8"><title></title></head></html>', 'default-src \'self\'')).toBe(`<html><head><meta charset="utf-8">${meta}<title></title></head></html>`);
      expect(writeContentSecurityPolicy('<!doctype html><meta CHARSET=utf-8><p>', 'default-src \'self\'')).toBe(`<!doctype html><meta CHARSET=utf-8>${meta}<p>`);
      expect(writeContentSecurityPolicy('<meta charset="utf-8"><p>', 'default-src \'self\'')).toBe(`<meta charset="utf-8">${meta}<p>`);
      // Elsewhere, the policy goes first: what precedes it would not be covered
      expect(writeContentSecurityPolicy('<head><script>a()</script><meta charset="utf-8"></head>', 'default-src \'self\'')).toMatch(/^<head><meta http-equiv/);
      expect(writeContentSecurityPolicy('<head><meta name="a"></head>', 'default-src \'self\'')).toBe(`<head>${meta}<meta name="a"></head>`);
    });
  });
});
