import { describe, expect, it } from 'vitest';
import { fillPageTemplate, isRedirectPage, toRenderedPage, writeRedirectPage } from './rendered-page.util';

const OUTLET = '<!--xd-ssr-->';

describe('toRenderedPage()', () => {
  it('gives the page of the HTML alone', () => {
    expect(toRenderedPage('<p>Hi</p>')).toEqual({ html: '<p>Hi</p>' });
  });

  it('keeps a page as it is', () => {
    const page = { html: '', status: 302, location: '/login' };
    expect(toRenderedPage(page)).toBe(page);
  });
});

describe('isRedirectPage()', () => {
  it('tells a status from 300 to 399 with a location', () => {
    expect(isRedirectPage({ html: '', status: 302, location: '/login' })).toBe(true);
    expect(isRedirectPage({ html: '', status: 300, location: '/a' })).toBe(true);
    expect(isRedirectPage({ html: '', status: 399, location: '/a' })).toBe(true);
  });

  it('tells no redirection without location, without status or out of the 3xx statuses', () => {
    expect(isRedirectPage({ html: '', status: 302 })).toBe(false);
    expect(isRedirectPage({ html: '', location: '/a' })).toBe(false);
    expect(isRedirectPage({ html: '', status: 299, location: '/a' })).toBe(false);
    expect(isRedirectPage({ html: '', status: 400, location: '/a' })).toBe(false);
  });
});

describe('fillPageTemplate()', () => {
  const template = `<html><head><title>App</title></head><body>${OUTLET}</body></html>`;

  it('writes the HTML in place of the outlet, its $ patterns as they are', () => {
    expect(fillPageTemplate(template, OUTLET, { html: '<p>$& $1</p>' })).toBe(`<html><head><title>App</title></head><body><p>$& $1</p></body></html>`);
  });

  it('writes the title, escaped, in place of the first title of the template', () => {
    expect(fillPageTemplate('<html><head><title lang="en">\nApp\n</title ></head><body><!--xd-ssr--></body></html>', OUTLET, { html: '', title: 'A & <b> $&' }))
      .toBe('<html><head><title>A &amp; &lt;b&gt; $&amp;</title></head><body></body></html>');
  });

  it('never takes the title of the page for the one of the template', () => {
    const html = '<svg><title>Icon</title></svg>';
    expect(fillPageTemplate(template, OUTLET, { html, title: 'Shop' })).toBe(`<html><head><title>Shop</title></head><body>${html}</body></html>`);
  });

  it('writes the title before the end of the head when the template has none, nowhere without a head', () => {
    expect(fillPageTemplate(`<html><head></HEAD ><body>${OUTLET}</body></html>`, OUTLET, { html: '', title: 'Shop' })).toBe('<html><head><title>Shop</title></HEAD ><body></body></html>');
    expect(fillPageTemplate(OUTLET, OUTLET, { html: 'x', title: 'Shop' })).toBe('x');
  });
});

describe('writeRedirectPage()', () => {
  it('goes to the URL by a refresh, a canonical link and a link, escaped', () => {
    const page = writeRedirectPage('/a?b=1&c="<x>"');
    const url = '/a?b=1&amp;c=&quot;&lt;x&gt;&quot;';
    expect(page).toContain(`<meta http-equiv="refresh" content="0; url=${url}">`);
    expect(page).toContain(`<link rel="canonical" href="${url}">`);
    expect(page).toContain(`<a href="${url}">/a?b=1&amp;c="&lt;x&gt;"</a>`);
    expect(page).not.toContain('<script');
  });
});
