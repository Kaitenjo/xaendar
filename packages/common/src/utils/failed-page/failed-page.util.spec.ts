import { describe, expect, it } from 'vitest';
import { _keepFailedPageCookies, _readFailedPageCookies, _setCookiesOf } from './failed-page.util';

describe('_setCookiesOf', () => {
  it('gives the cookies of the headers, whatever the case of their name, but the ones Node refuses', () => {
    expect(_setCookiesOf({ 'Set-Cookie': ['a=1; Path=/', 'b=\u0001', 'c=\u20ac', 'd=\u00e9'], 'cache-control': 'public' })).toEqual(['a=1; Path=/', 'd=\u00e9']);
    expect(_setCookiesOf({ 'set-cookie': 'a=1' })).toEqual(['a=1']);
    expect(_setCookiesOf(undefined)).toEqual([]);
  });
});

describe('_keepFailedPageCookies', () => {
  it('keeps on the request the cookies of a page which failed, and nothing for one without cookies', () => {
    const request = new Request('http://localhost/');
    _keepFailedPageCookies(request, { 'cache-control': 'public' });
    expect(_readFailedPageCookies(request)).toBeUndefined();

    _keepFailedPageCookies(request, { 'cache-control': 'public', 'set-cookie': ['session=new'] });
    expect(_readFailedPageCookies(request)).toEqual(['session=new']);
    // The key the server of an application reads, whose copy of the module is not the one of the build
    expect((request as unknown as Record<symbol, unknown>)[Symbol.for('xaendar.failedPageCookies')]).toEqual(['session=new']);
  });
});
