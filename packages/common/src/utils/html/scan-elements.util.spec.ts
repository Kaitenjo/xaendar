import { describe, expect, it } from 'vitest';
import { scanElements } from './scan-elements.util';

/**
 * The elements of a page by name, with their attributes as plain values.
 *
 * @param html - The page.
 * @returns The names, attributes and texts.
 */
function scan(html: string): unknown[] {
  return scanElements(html).map(({ name, attributes, text }) => ({
    name,
    attributes: Object.fromEntries(Array.from(attributes, ([key, { value }]) => [key, value])),
    ...text === undefined ? {} : { text }
  }));
}

describe('scanElements()', () => {
  it('reads the start tags with their attributes and their indexes, the doctype included', () => {
    const html = '<!DOCTYPE html><html lang=en><HEAD><Meta Charset="utf-8" name = \'x\' async/></head><body></body></html>';
    const elements = scanElements(html);
    expect(scan(html)).toEqual([
      { name: '!doctype', attributes: {} },
      { name: 'html', attributes: { lang: 'en' } },
      { name: 'head', attributes: {} },
      { name: 'meta', attributes: { charset: 'utf-8', name: 'x', async: '' } },
      { name: 'body', attributes: {} }
    ]);
    const meta = elements[3];
    expect(html.slice(meta.start, meta.end)).toBe('<Meta Charset="utf-8" name = \'x\' async/>');
    const name = meta.attributes.get('name')!;
    expect(html.slice(name.start, name.end)).toBe('name = \'x\'');
    const async = meta.attributes.get('async')!;
    expect(html.slice(async.start, async.end)).toBe('async');
    expect(elements[1].attributes.get('lang')).toEqual({ value: 'en', start: 21, end: 28 });
  });

  it('keeps the first attribute of a name, and an attribute name starting with =', () => {
    expect(scan('<a href="/1" HREF="/2" =x=y>')).toEqual([{ name: 'a', attributes: { href: '/1', '=x': 'y' } }]);
  });

  it('passes over comments, end tags and processing instructions, and a < that opens no tag', () => {
    expect(scan('<!-- <p> --><?xml x?></div>a < b <3 <p>')).toEqual([{ name: 'p', attributes: {} }]);
    expect(scan('<!-- <p>')).toEqual([]);
    expect(scan('</p')).toEqual([]);
  });

  it('reads an attribute value holding any character, and a whole tag name', () => {
    expect(scan('<style-guide title="<style>" data-x=\'a>b\'><p>')).toEqual([
      { name: 'style-guide', attributes: { title: '<style>', 'data-x': 'a>b' } },
      { name: 'p', attributes: {} }
    ]);
  });

  it('reads the text of a raw-text element up to its end tag, or to the end of the page', () => {
    expect(scan('<script>"<p>"</SCRIPT ><title>a</title><style>b')).toEqual([
      { name: 'script', attributes: {}, text: '"<p>"' },
      { name: 'title', attributes: {}, text: 'a' },
      { name: 'style', attributes: {}, text: 'b' }
    ]);
  });

  it('gives the index after the end tag of an element with a text, after the start tag of the others', () => {
    const html = '<!doctype html><p><title>a</title ><style>b';
    expect(scanElements(html).map(({ start, close }) => html.slice(start, close))).toEqual(['<!doctype html>', '<p>', '<title>a</title >', '<style>b']);
  });

  it('reads an element ending with /> in an SVG or a MathML as a whole one, in HTML as its start tag', () => {
    const texts = (html: string) => scanElements(html).filter(({ text }) => text !== undefined).map(({ name, text }) => [name, text]);
    expect(texts('<svg><title/><style /><path/></svg><style>p{}</style>')).toEqual([['title', ''], ['style', ''], ['style', 'p{}']]);
    expect(texts('<math><script/></math><script>1</script>')).toEqual([['script', ''], ['script', '1']]);
    expect(texts('<svg/><style/>p{}</style>')).toEqual([['style', 'p{}']]);
    expect(texts('<svg><style lang=x/>a{}</style></svg><p/></p>')).toEqual([['style', 'a{}']]);
    expect(texts('<svg><foreignObject><p></p><style/>a{}</style></foreignObject><title/></svg>')).toEqual([['style', 'a{}'], ['title', '']]);
  });

  it('reads the text of an SVG as the browser does: its CDATA sections, its comments and its character references', () => {
    const texts = (html: string) => scanElements(html).map(({ text }) => text).filter(text => text !== undefined);
    expect(texts('<svg><style><![CDATA[a>b{}&gt;]]> i&GT;b{}<!-- c -->&#39;&#x41;&#x110000;&apos;&nbsp;</style></svg><style>a&gt;<![CDATA[b]]></style>')).toEqual(['a>b{}&gt; i>b{}\'A\uFFFD\'&nbsp;', 'a&gt;<![CDATA[b]]>']);
    expect(texts('<svg><style><![CDATA[a{}</style><text><![CDATA[<style>]]></text></svg><title>t</title>')).toEqual(['a{}', 't']);
    expect(texts('<svg><![CDATA[<style>a{}</style>')).toEqual([]);
  });

  it('reads the text of a noscript as text with scripting, as elements without', () => {
    const html = '<noscript><link rel="canonical"></noscript><p>';
    expect(scan(html)).toEqual([{ name: 'noscript', attributes: {} }, { name: 'link', attributes: { rel: 'canonical' } }, { name: 'p', attributes: {} }]);
    expect(scanElements(html, { scripting: true }).map(({ name, text }) => [name, text])).toEqual([['noscript', '<link rel="canonical">'], ['p', undefined]]);
  });

  it('drops a tag the page ends in', () => {
    expect(scan('<p><a href="x')).toEqual([{ name: 'p', attributes: {} }]);
    expect(scan('<p><a href')).toEqual([{ name: 'p', attributes: {} }]);
    expect(scan('<p><a href=')).toEqual([{ name: 'p', attributes: {} }]);
  });
});
