import { describe, expect, it } from 'vitest';
import { isTrustedAttribute } from './trusted-attributes.utils';

describe('isTrustedAttribute', () => {
  it.each([['iframe', 'srcdoc'], ['object', 'data'], ['object', 'codeBase'], ['EMBED', 'src'], ['body', 'onload'], ['x-a', 'onClick']])('tells <%s %s> asks for a trusted value', (tagName, name) => {
    expect(isTrustedAttribute(tagName, name)).toBe(true);
  });

  it.each([['iframe', 'src'], ['img', 'src'], ['link', 'href'], ['data', 'value'], ['x-a', 'data'], ['object', 'type']])('tells <%s %s> takes any text', (tagName, name) => {
    expect(isTrustedAttribute(tagName, name)).toBe(false);
  });
});
