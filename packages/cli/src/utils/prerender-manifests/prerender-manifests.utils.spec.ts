import { describe, expect, it } from 'vitest';
import { findUnwritableRedirect, isRedirectFormat, isSiteUrl, writeRedirects, writeSitemap } from './prerender-manifests.utils';

describe('isRedirectFormat()', () => {
  it.each([['_redirects', true], ['json', true], ['toString', false], ['', false], [true, false], [undefined, false]])('reads %j as %s', (value, expected) => {
    expect(isRedirectFormat(value)).toBe(expected);
  });
});

describe('isSiteUrl()', () => {
  it.each([
    ['https://example.com', true],
    ['http://localhost:4200/docs/', true],
    ['example.com', false],
    ['/docs', false],
    ['ftp://example.com', false],
    ['https://example.com?page=1', false],
    ['https://example.com#top', false],
    ['https://user:secret@example.com', false],
    ['https://user@example.com', false],
    ['', false],
    [true, false]
  ])('reads %j as %s', (value, expected) => {
    expect(isSiteUrl(value)).toBe(expected);
  });
});

describe('writeSitemap()', () => {
  it('lists the URL of each page under the site, escaped for XML', () => {
    expect(writeSitemap('https://example.com', ['/', '/about', '/search?q=tea&lang=<it>\'"'])).toBe(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://example.com/</loc></url>
  <url><loc>https://example.com/about</loc></url>
  <url><loc>https://example.com/search?q=tea&#38;lang=&#60;it&#62;&#39;&#34;</loc></url>
</urlset>
`);
  });

  it('writes the pages under the folder the site is served from', () => {
    expect(writeSitemap('https://example.com/docs/', ['/about'])).toContain('<loc>https://example.com/docs/about</loc>');
  });

  it('writes an empty set without pages', () => {
    expect(writeSitemap('https://example.com', [])).toBe('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n</urlset>\n');
  });
});

describe('writeRedirects()', () => {
  const redirects = [{ from: '/old', to: '/about', status: 301 }, { from: '/shop', to: 'https://shop.example.com/', status: 302 }];

  it('writes one rule per line in _redirects', () => {
    expect(writeRedirects('_redirects', redirects)).toBe('/old /about 301\n/shop https://shop.example.com/ 302\n');
  });

  it('keeps the rules the file holds already before its own, each on its line', () => {
    expect(writeRedirects('_redirects', redirects.slice(0, 1), '/a /b 301')).toBe('/a /b 301\n/old /about 301\n');
    expect(writeRedirects('_redirects', redirects.slice(0, 1), '/a /b 301\n')).toBe('/a /b 301\n/old /about 301\n');
  });

  it('writes an array of the redirects in redirects.json, whatever the file held', () => {
    expect(JSON.parse(writeRedirects('json', redirects, '[]'))).toEqual(redirects);
  });
});

describe('findUnwritableRedirect()', () => {
  it.each([['/a b'], ['/a\nb /c 301'], ['/a\tb'], ['/a\u0000']])('finds the redirect whose location %j would end its field or begin a rule', to => {
    const redirect = { from: '/old', to, status: 302 };

    expect(findUnwritableRedirect([{ from: '/fine', to: '/about', status: 301 }, redirect])).toBe(redirect);
  });

  it.each([['/files/*'], ['/users/:id'], ['/*']])('finds the redirect whose path %j reads as a pattern', from => {
    const redirect = { from, to: '/about', status: 302 };

    expect(findUnwritableRedirect([redirect])).toBe(redirect);
  });

  it('finds none among redirects written as URLs', () => {
    expect(findUnwritableRedirect([{ from: '/old:1', to: '/about%20us?x=1#top', status: 301 }])).toBeUndefined();
  });
});
