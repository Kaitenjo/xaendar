import { describe, expect, it } from 'vitest';
import { getEarlyHints } from './early-hints.util';

describe('getEarlyHints', () => {
  it('names the module scripts, the style sheets and the preloads of a template, each once', () => {
    const template = [
      '<!DOCTYPE html><html><head><title>Shop</title><base href="/shop/">',
      '<script type="module" crossorigin src="/assets/index.js"></script>',
      '<link rel="modulepreload" crossorigin href="/assets/common.js"><link rel="modulepreload" crossorigin href="/assets/common.js">',
      '<link rel="stylesheet" crossorigin="anonymous" href="/assets/index.css">',
      '<link rel="preload" as="font" type="font/woff2" crossorigin="use-credentials" href="https://cdn.example/inter.woff2?a=1&amp;b=2">',
      '</head><body></body></html>'
    ].join('');

    expect(getEarlyHints(template)).toEqual([
      '</assets/index.js>; rel=modulepreload; crossorigin',
      '</assets/common.js>; rel=modulepreload; crossorigin',
      '</assets/index.css>; rel=preload; as=style; crossorigin',
      '<https://cdn.example/inter.woff2?a=1&b=2>; rel=preload; as=font; crossorigin=use-credentials'
    ]);
  });

  it('leaves out what the page may not load, and the relative URLs, which a browser would resolve against the request', () => {
    const template = [
      '<script src="/classic.js"></script><script type="module">start()</script>',
      '<link href="/none"><link rel="icon" href="/icon.svg"><link rel="stylesheet" media="print" href="/print.css">',
      '<link rel="preload" href="/any"><link rel="preload" as="x;y" href="/any"><link rel="preload" as="image" media="(width > 40em)" href="/wide.png">',
      '<link rel="preload" as="image" imagesrcset="/a.png 2x" href="/a.png"><a href="/about">About</a>',
      '<script type="module" src="./assets/index.js"></script><link rel="stylesheet" href="assets/index.css">'
    ].join('');

    expect(getEarlyHints(template)).toEqual([]);
  });

  it('encodes the characters out of ASCII, which a header cannot carry, leaving the ones already encoded', () => {
    expect(getEarlyHints('<link rel="stylesheet" href="/città večer%20\u{1F600}.css?a=è&amp;b=1">')).toEqual(['</citt%C3%A0%20ve%C4%8Der%20%F0%9F%98%80.css?a=%C3%A8&b=1>; rel=preload; as=style']);
  });

  it('encodes the characters that would end the header', () => {
    expect(getEarlyHints('<link rel="stylesheet" href="/a b>, </c">')).toEqual(['</a%20b%3E,%20%3C/c>; rel=preload; as=style']);
  });
});
