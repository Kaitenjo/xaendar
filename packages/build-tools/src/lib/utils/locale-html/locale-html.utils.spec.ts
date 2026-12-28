import { describe, expect, it } from 'vitest';
import { writeLocaleHtml } from './locale-html.utils';

const IT = { lang: 'it', dir: 'ltr' } as const;

describe('writeLocaleHtml', () => {
  it('adds lang and dir to an <html> that has none, keeping its other attributes', () => {
    expect(writeLocaleHtml('<!DOCTYPE html><html class="a"><head></head></html>', IT)).toBe('<!DOCTYPE html><html lang="it" dir="ltr" class="a"><head></head></html>');
  });

  it('replaces the lang and dir it has, whatever their quotes and case, and adds the one it lacks', () => {
    expect(writeLocaleHtml('<html lang=en dir=\'rtl\'><body></body></html>', IT)).toBe('<html lang="it" dir="ltr"><body></body></html>');
    expect(writeLocaleHtml('<HTML LANG="en"></HTML>', { lang: 'ar', dir: 'rtl' })).toBe('<HTML dir="rtl" lang="ar"></HTML>');
    expect(writeLocaleHtml('<html dir="rtl"></html>', IT)).toBe('<html lang="it" dir="ltr"></html>');
  });

  it('writes the one it lacks right after the name of the element', () => {
    expect(writeLocaleHtml('<html class="a" lang="en"></html>', IT)).toBe('<html dir="ltr" class="a" lang="it"></html>');
  });

  it('escapes the values', () => {
    expect(writeLocaleHtml('<html></html>', { lang: 'a"b', dir: 'ltr' })).toBe('<html lang="a&quot;b" dir="ltr"></html>');
  });

  it('never takes a comment or a script for the <html>', () => {
    const page = '<!-- <html lang="en"> --><html lang="en"><head><script>const a = "<html lang=\'de\'>";</script></head></html>';

    expect(writeLocaleHtml(page, IT)).toBe('<!-- <html lang="en"> --><html dir="ltr" lang="it"><head><script>const a = "<html lang=\'de\'>";</script></head></html>');
  });

  it('writes a <base> first in the head when it has none', () => {
    expect(writeLocaleHtml('<html><head><meta charset="utf-8"></head></html>', { ...IT, base: '/it/' })).toBe('<html lang="it" dir="ltr"><head><base href="/it/"><meta charset="utf-8"></head></html>');
  });

  it('replaces the href of the <base> it has, or adds it', () => {
    expect(writeLocaleHtml('<html><head><base href="/"><title>x</title></head></html>', { ...IT, base: '/app/it/' })).toBe('<html lang="it" dir="ltr"><head><base href="/app/it/"><title>x</title></head></html>');
    expect(writeLocaleHtml('<html><head><base target="_blank"></head></html>', { ...IT, base: '/it/' })).toBe('<html lang="it" dir="ltr"><head><base href="/it/" target="_blank"></head></html>');
  });

  it('keeps the <base> it has without a base given', () => {
    expect(writeLocaleHtml('<html><head><base href="/x/"></head></html>', IT)).toBe('<html lang="it" dir="ltr"><head><base href="/x/"></head></html>');
    expect(writeLocaleHtml('<html><head></head></html>', IT)).toBe('<html lang="it" dir="ltr"><head></head></html>');
  });

  it('writes the preload of the catalog before the first module script, else first in the head', () => {
    const options = { ...IT, base: '/it/', preload: '/assets/messages-it-x.js' };
    const link = '<link rel="modulepreload" crossorigin href="/assets/messages-it-x.js">';

    expect(writeLocaleHtml('<html><head><script>a</script><script type="module" src="/a.js"></script></head></html>', options)).toBe(`<html lang="it" dir="ltr"><head><base href="/it/"><script>a</script>${link}<script type="module" src="/a.js"></script></head></html>`);
    expect(writeLocaleHtml('<html><head><title>x</title></head></html>', options)).toBe(`<html lang="it" dir="ltr"><head><base href="/it/">${link}<title>x</title></head></html>`);
    expect(writeLocaleHtml('<div></div>', options)).toBe('<div></div>');
  });

  it('leaves out what the page has no element for', () => {
    expect(writeLocaleHtml('<div>x</div>', { ...IT, base: '/it/' })).toBe('<div>x</div>');
    expect(writeLocaleHtml('<html><body></body></html>', { ...IT, base: '/it/' })).toBe('<html lang="it" dir="ltr"><body></body></html>');
  });
});
