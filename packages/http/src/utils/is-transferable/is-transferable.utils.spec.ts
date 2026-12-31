import { describe, expect, it } from 'vitest';
import type { ServerPage } from '../../types/server-page.type';
import { isTransferable, type AnsweredRequest } from './is-transferable.utils';

/**
 * A page answering a request with the headers given, `null` for none (`xd prerender`), and giving its response others.
 */
function pageOf(request: Record<string, string> | null = {}, headers?: ServerPage['headers']): ServerPage {
  return { base: '/', signal: undefined, headers, ...(request && { request: new Request('https://shop.example/', { headers: request }) }) };
}

/**
 * A request to the site, as the server sends it for a visitor without cookies.
 */
function reach(given: Partial<AnsweredRequest> = {}): AnsweredRequest {
  return { credentialed: false, due: false, cookies: true, unset: false, language: 'page', ...given };
}

/**
 * A response with the headers given.
 */
function answer(headers?: Record<string, string>): Response {
  return new Response('{}', { headers });
}

describe('isTransferable()', () => {
  it('refuses the value of a request with credentials of its own', () => {
    expect(isTransferable(pageOf(), answer(), reach())).toBe(true);
    expect(isTransferable(pageOf(), answer(), reach({ credentialed: true }))).toBe(false);
  });

  it('refuses the value of an answer whose cookies the page does not give the browser', () => {
    expect(isTransferable(pageOf(), answer(), reach({ unset: true }))).toBe(false);
  });

  it('refuses the value of a request the cookies of the page are for when a cache may give the page to others', () => {
    const transferable = (headers?: ServerPage['headers'], due = true): boolean => isTransferable(pageOf({}, headers), answer(), reach({ due }));
    expect(transferable({ 'Cache-Control': 'public, s-maxage=600' })).toBe(false);
    expect(transferable({ Vary: 'Cookie', 'cache-control': 'no-cache' })).toBe(false);
    expect(transferable({ 'cache-control': 'private="Set-Cookie", max-age=60' })).toBe(false);
    expect(transferable({ 'cache-control': ['max-age=0', 'Private'] })).toBe(true);
    expect(transferable({ 'cache-control': 'no-store' })).toBe(true);
    expect(transferable({ Vary: 'Cookie' })).toBe(true);
    expect(transferable()).toBe(true);
    // No cookie on the page: the value is the one of a guest
    expect(transferable({ 'cache-control': 'public' }, false)).toBe(true);
  });

  it('refuses an answer depending on the visitor when the server cannot know whether they are signed in', () => {
    const personal: Record<string, string>[] = [{ Vary: 'Accept, cookie' }, { Vary: '*' }, { 'Cache-Control': 'private, no-cache' }, { 'Cache-Control': 'no-store' }];
    const same: Record<string, string>[] = [{}, { Vary: 'Accept-Encoding, X-Cookie' }, { 'Cache-Control': 'max-age=60' }];
    // Prerendered, kept by a cache, opened by a link of another site
    for (const page of [pageOf(null), pageOf({}, { 'cache-control': 'public' }), pageOf({ 'sec-fetch-site': 'cross-site' })]) {
      expect(personal.map(headers => isTransferable(page, answer(headers), reach()))).toEqual([false, false, false, false]);
      expect(same.map(headers => isTransferable(page, answer(headers), reach()))).toEqual([true, true, true]);
      // The browser sends no cookie there: every visitor gets the answer of a guest
      expect(isTransferable(page, answer({ Vary: 'Cookie' }), reach({ cookies: false }))).toBe(true);
    }

    for (const site of ['none', 'same-origin', 'same-site']) {
      expect(isTransferable(pageOf({ 'sec-fetch-site': site }), answer({ Vary: 'Cookie' }), reach({ due: true }))).toBe(true);
    }
  });

  it('refuses an answer depending on the language when the request did not have the one of the visitor', () => {
    const answers = [answer({ Vary: 'Origin, Accept-Language' }), answer({ Vary: '*' }), answer({ Vary: 'Origin' }), answer()];
    const transferable = (page: ServerPage, language: AnsweredRequest['language']): boolean[] => answers.map(response => isTransferable(page, response, reach({ cookies: false, language })));
    expect(transferable(pageOf(), 'page')).toEqual([true, true, true, true]);
    expect(transferable(pageOf(), undefined)).toEqual([false, false, true, true]);
    // The language of the first visitor, in a page others receive
    expect(transferable(pageOf({}, { 'cache-control': 'public' }), 'page')).toEqual([false, false, true, true]);
    // The request gives its own, in the browser as on the server
    expect(transferable(pageOf(null), 'request')).toEqual([true, true, true, true]);
    expect(transferable(pageOf(null), undefined)).toEqual([false, false, true, true]);
  });
});
