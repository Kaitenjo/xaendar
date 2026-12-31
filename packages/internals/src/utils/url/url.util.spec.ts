import { afterEach, describe, expect, it, vi } from 'vitest';
import { isLinear } from '../../testing/time-growth.testing';
import { cleanUrl, everySrcsetUrl, holdsUnsafeUrl, holdsUrlList, holdsUrls, isMediaDataUrl, isResourceUrlAttribute, isUnsafeUrl, isUntrustedResourceUrl, isUrlAttribute, readUrlOrigin, readUrlScheme, showsUrl } from './url.util';

const TAB = String.fromCharCode(9);
const LINE_FEED = String.fromCharCode(10);
const CARRIAGE_RETURN = String.fromCharCode(13);
const NULL = String.fromCharCode(0);

describe('isUrlAttribute()', () => {
  it('tells the attributes holding a single URL, of HTML and of SVG', () => {
    expect(isUrlAttribute('href')).toBe(true);
    expect(isUrlAttribute('xlink:href')).toBe(true);
    expect(isUrlAttribute('formaction')).toBe(true);
    expect(isUrlAttribute('srcset')).toBe(false);
    expect(isUrlAttribute('title')).toBe(false);
    expect(isUrlAttribute('code')).toBe(false);
  });
});

describe('cleanUrl()', () => {
  it('removes the control characters and the spaces at the ends, and the tabs and the line breaks anywhere', () => {
    expect(cleanUrl(`${NULL} java${TAB}scr${LINE_FEED}ipt${CARRIAGE_RETURN}:a b `)).toBe('javascript:a b');
    expect(cleanUrl('   ')).toBe('');
  });

  it('reads an image of some megabytes, as a data: URL, in a time linear in its size', () => {
    const create = (length: number): string => `data:image/png;base64,${'iVBORw0K'.repeat(length)}`;
    const image = create(1_000_000);

    expect(cleanUrl(` ${image}${LINE_FEED}`)).toBe(image);
    expect(isLinear(cleanUrl, 125_000, length => ` ${create(length)}${LINE_FEED}`)).toBe(true);
  });
});

describe('readUrlScheme()', () => {
  it('reads the scheme, lowercase, and none for a relative URL', () => {
    expect(readUrlScheme('HTTPS://a.b')).toBe('https');
    expect(readUrlScheme('a/b:c')).toBeUndefined();
    expect(readUrlScheme('/path')).toBeUndefined();
  });
});

describe('isMediaDataUrl()', () => {
  it('tells the data: URLs of an image, an audio or a video in base64', () => {
    expect(isMediaDataUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(isMediaDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isMediaDataUrl('data:image/svg+xml;base64,PHN2Zz4=', true)).toBe(true);
    expect(isMediaDataUrl('data:text/html,x', true)).toBe(false);
  });
});

describe('isUnsafeUrl()', () => {
  it.each([
    ['javascript:alert(1)'],
    [' JavaScript:alert(1)'],
    [`java${TAB}script:alert(1)`],
    ['vbscript:msgbox(1)'],
    ['data:text/html,<script>alert(1)</script>'],
    ['data:image/svg+xml;base64,PHN2Zz4=']
  ])('tells %j runs code', url => {
    expect(isUnsafeUrl(url)).toBe(true);
  });

  it.each([
    ['https://example.com'],
    ['mailto:a@b.c'],
    ['myapp:open'],
    ['/path?javascript:a'],
    ['page#javascript:a'],
    ['data:image/png;base64,iVBORw0KGgo='],
    ['']
  ])('tells %j runs no code', url => {
    expect(isUnsafeUrl(url)).toBe(false);
  });
});

describe('isUnsafeUrl() of a URL shown as media', () => {
  it.each([
    ['data:image/svg+xml,%3csvg%3e'],
    ['data:image/svg+xml;utf8,<svg></svg>'],
    ['data:image/svg+xml;base64,PHN2Zz4='],
    ['data:image/x-icon;base64,AAAB'],
    ['data:audio/webm;codecs=opus;base64,GkXf'],
    ['DATA:video/webm;codecs=vp8,opus;base64,GkXf'],
    ['data:text/vtt;base64,V0VCVlRU'],
    ['data:text/vtt,WEBVTT']
  ])('tells %j runs no code', url => {
    expect(isUnsafeUrl(url, true)).toBe(false);
  });

  it.each([
    [`java${TAB}script:alert(1)`],
    ['vbscript:msgbox(1)'],
    ['data:text/html,<script>alert(1)</script>'],
    ['data:text/vtt+html,<script>alert(1)</script>'],
    ['data:application/xhtml+xml,<html/>'],
    ['data:,image/png']
  ])('tells %j runs code', url => {
    expect(isUnsafeUrl(url, true)).toBe(true);
  });
});

describe('holdsUrls()', () => {
  it('tells the attributes holding one URL or a list of them', () => {
    expect(holdsUrls('href')).toBe(true);
    expect(holdsUrls('srcset')).toBe(true);
    expect(holdsUrls('imagesrcset')).toBe(true);
    expect(holdsUrls('ping')).toBe(true);
    expect(holdsUrls('title')).toBe(false);
  });
});

describe('holdsUrlList()', () => {
  it('tells the attributes holding a list of URLs', () => {
    expect(['srcset', 'imagesrcset', 'ping', 'src', 'title'].filter(holdsUrlList)).toEqual(['srcset', 'imagesrcset', 'ping']);
  });
});

describe('showsUrl()', () => {
  it('tells the attributes whose URL is shown, the href of an SVG image among them', () => {
    expect(showsUrl('img', 'src')).toBe(true);
    expect(showsUrl('video', 'poster')).toBe(true);
    expect(showsUrl('image', 'href')).toBe(true);
    expect(showsUrl('image', 'xlink:href')).toBe(true);
    expect(showsUrl('image', 'title')).toBe(false);
    expect(showsUrl('a', 'href')).toBe(false);
  });
});

describe('holdsUnsafeUrl()', () => {
  it('checks the single URL of an attribute', () => {
    expect(holdsUnsafeUrl('href', 'javascript:alert(1)')).toBe(true);
    expect(holdsUnsafeUrl('href', '/home')).toBe(false);
  });

  it('checks every image of a srcset', () => {
    expect(holdsUnsafeUrl('srcset', 'a.png 1x, javascript:alert(1) 2x')).toBe(true);
    expect(holdsUnsafeUrl('srcset', 'a ((), javascript:alert(1) 1x')).toBe(true);
    expect(holdsUnsafeUrl('imagesrcset', 'a.png 1x, b.png 2x')).toBe(false);
  });

  it.each([['src'], ['poster'], ['background'], ['srcset'], ['imagesrcset']])('keeps an SVG image in %s, where the browser runs none of its code', name => {
    expect(holdsUnsafeUrl(name, 'data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(holdsUnsafeUrl(name, 'data:text/html;base64,PHN2Zz4=')).toBe(true);
  });

  it('refuses an SVG image in an attribute opening it, or loading it as a resource', () => {
    expect(holdsUnsafeUrl('href', 'data:image/svg+xml;base64,PHN2Zz4=')).toBe(true);
    expect(holdsUnsafeUrl('ping', '/track data:image/svg+xml;base64,PHN2Zz4=')).toBe(true);
    expect(holdsUnsafeUrl('src', 'data:image/svg+xml;base64,PHN2Zz4=', true)).toBe(true);
    expect(holdsUnsafeUrl('src', 'data:image/png;base64,iVBORw0KGgo=', true)).toBe(false);
  });

  it('checks every URL of a ping', () => {
    expect(holdsUnsafeUrl('ping', '/track  javascript:alert(1)')).toBe(true);
    expect(holdsUnsafeUrl('ping', '/track https://a.b/c')).toBe(false);
  });
});

describe('everySrcsetUrl()', () => {
  it('reads the URL of each candidate, as the browser reads them', () => {
    const urls = new Array<string>();
    expect(everySrcsetUrl(' a.png 1x,b.png,, c.png (x, y) 2x , d.png', url => urls.push(url) > 0)).toBe(true);
    expect(urls).toEqual(['a.png', 'b.png', 'c.png', 'd.png']);
  });

  it('closes every parenthesis of the descriptors at the first `)`, as the browser does', () => {
    const urls = new Array<string>();
    expect(everySrcsetUrl('a ((), javascript:alert(1) 1x, b (x(y), c 1x, d ), e', url => urls.push(url) > 0)).toBe(true);
    expect(urls).toEqual(['a', 'javascript:alert(1)', 'b', 'c', 'd', 'e']);
  });

  it('drops the commas ending a URL in a time linear in their number', () => {
    const urls = new Array<string>();

    expect(everySrcsetUrl(`a${','.repeat(80_000)}b,,, c,`, url => urls.push(url) > 0)).toBe(true);
    expect(isLinear(length => everySrcsetUrl(`a${','.repeat(length)}b,,, c,`, () => true), 10_000)).toBe(true);
    expect(urls).toEqual([`a${','.repeat(80_000)}b`, 'c']);
  });

  it('stops at the first URL failing the test', () => {
    expect(everySrcsetUrl('a.png 1x, bad.png (2x)) 2x', url => url !== 'bad.png')).toBe(false);
  });
});

describe('isResourceUrlAttribute()', () => {
  it('tells the attributes loading a resource into the page', () => {
    expect(isResourceUrlAttribute('iframe', 'src')).toBe(true);
    expect(isResourceUrlAttribute('object', 'data')).toBe(true);
    expect(isResourceUrlAttribute('base', 'href')).toBe(true);
    expect(isResourceUrlAttribute('img', 'src')).toBe(false);
    expect(isResourceUrlAttribute('iframe', 'name')).toBe(false);
  });

  it('tells the code of an <embed>, which the browser loads as its src, not the one of another element', () => {
    expect(isResourceUrlAttribute('embed', 'src')).toBe(true);
    expect(isResourceUrlAttribute('embed', 'code')).toBe(true);
    expect(isResourceUrlAttribute('docs-code', 'code')).toBe(false);
  });
});

describe('isUntrustedResourceUrl()', () => {
  const trusted = ['https://cdn.example.com'];

  it.each([
    ['/frame.html'],
    ['frame.html'],
    ['https://cdn.example.com/frame.html'],
    ['  HTTPS://CDN.example.com/frame.html'],
    ['//cdn.example.com/frame.html']
  ])('trusts %j', url => {
    expect(isUntrustedResourceUrl(url, trusted)).toBe(false);
  });

  it.each([
    ['https://evil.com/frame.html'],
    ['//evil.com/frame.html'],
    ['/\\evil.com/frame.html'],
    ['http://cdn.example.com/frame.html'],
    ['javascript:alert(1)'],
    ['data:text/html,<p>']
  ])('does not trust %j', url => {
    expect(isUntrustedResourceUrl(url, trusted)).toBe(true);
  });

  describe('on a page served over http', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('reads a URL starting with // as https:, as the server does: an http origin is trusted for the URLs writing their scheme', () => {
      vi.stubGlobal('location', { protocol: 'http:' });

      expect(isUntrustedResourceUrl('//localhost:5000/x', ['http://localhost:5000'])).toBe(true);
      expect(isUntrustedResourceUrl('http://localhost:5000/x', ['http://localhost:5000'])).toBe(false);
      expect(isUntrustedResourceUrl('//cdn.example.com/x', ['https://cdn.example.com'])).toBe(false);
    });
  });
});

describe('readUrlOrigin()', () => {
  it('reads the origin of a URL, null for none', () => {
    expect(readUrlOrigin('https://a.b:8080/c')).toBe('https://a.b:8080');
    expect(readUrlOrigin('javascript:a')).toBe('null');
    expect(readUrlOrigin('http://[')).toBe('null');
  });
});
