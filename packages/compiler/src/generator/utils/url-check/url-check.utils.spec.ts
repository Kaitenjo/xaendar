import { describe, expect, it } from 'vitest';
import { appendUrlCheck, getUrlCheck, toUrlCheckCall } from './url-check.utils';

describe('getUrlCheck()', () => {
  it('checks the URLs of the attributes holding them', () => {
    expect(getUrlCheck('a', 'href', {})).toBe('link');
    expect(getUrlCheck('img', 'srcSet', {})).toBe('list');
    expect(getUrlCheck('a', 'ping', {})).toBe('list');
    expect(getUrlCheck('img', 'src', {})).toBe('media');
    expect(getUrlCheck('image', 'xlink:href', {})).toBe('media');
  });

  it('checks the origin of the resources an attribute loads into the page', () => {
    expect(getUrlCheck('IFRAME', 'SRC', {})).toBe('resource');
    expect(getUrlCheck('link', 'href', {})).toBe('resource');
    expect(getUrlCheck('object', 'data', {})).toBe('resource');
    expect(getUrlCheck('embed', 'code', {})).toBe('resource');
  });

  it('checks nothing in the attributes holding no URL', () => {
    expect(getUrlCheck('a', 'title', {})).toBeUndefined();
    expect(getUrlCheck('docs-code', 'code', {})).toBeUndefined();
  });

  it('checks no text an extension checked while building', () => {
    expect(getUrlCheck('a', 'href', { checkedUrl: true })).toBeUndefined();
    expect(getUrlCheck('iframe', 'src', { checkedUrl: true })).toBeUndefined();
  });
});

describe('appendUrlCheck()', () => {
  it('appends the checks the runtime makes', () => {
    const members = ['name: \'src\''];
    appendUrlCheck(members, 'resource');
    expect(members).toEqual(['name: \'src\'', 'url: _checkUrl', 'resource: true']);
  });

  it('appends only the check of the URLs for an attribute loading no resource', () => {
    const members = new Array<string>();
    appendUrlCheck(members, 'link');
    expect(members).toEqual(['url: _checkLinkUrl']);
  });
});

describe('toUrlCheckCall()', () => {
  it('writes the call checking the URLs of a value', () => {
    expect(toUrlCheckCall('href', 'value', 'link')).toBe('_checkLinkUrl(\'href\', value)');
    expect(toUrlCheckCall('src', 'value', 'media')).toBe('_checkMediaUrl(\'src\', value)');
    expect(toUrlCheckCall('srcset', 'value', 'list')).toBe('_checkUrl(\'srcset\', value)');
    expect(toUrlCheckCall('src', 'value', 'resource')).toBe('_checkUrl(\'src\', value, true)');
  });
});
