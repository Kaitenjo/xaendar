import { describe, expect, it } from 'vitest';
import { getTagAttributes } from './tag-attributes.utils';

/**
 * Returns the attributes of the tag at the `|` marking the offset, or at the end of the template.
 */
const attributesOf = (template: string) => {
  const offset = template.includes('|') ? template.indexOf('|') : template.length;
  return getTagAttributes(template.replace('|', ''), offset);
};

describe('getTagAttributes', () => {
  it('lists the attributes written before the offset', () => {
    expect(attributesOf('<a href="x" class="y" ')).toEqual(['href', 'class']);
    expect(attributesOf('<a>')).toEqual([]);
  });

  it('lists the ones after the offset when the tag can be read to its end, and leaves out the one being written', () => {
    expect(attributesOf('<a href="x" ti| rel="y">text</a>')).toEqual(['href', 'rel']);
    expect(attributesOf('<a |title="x">')).toEqual(['title']);
    expect(attributesOf('<img alt="x" i18n.al| src="y" />')).toEqual(['alt', 'src']);
  });

  it('reads the tag the offset is in, not the ones before', () => {
    expect(attributesOf('<a href="x"></a><b title="y" |></b>')).toEqual(['title']);
    expect(attributesOf('<a href="x" >text <b | title="y"></b></a>')).toEqual(['title']);
  });

  it('finds none outside of an opening tag', () => {
    expect(attributesOf('text |')).toEqual([]);
    expect(attributesOf('')).toEqual([]);
  });

  it('reads the attributes before the offset when the template cannot be lexed after it', () => {
    expect(attributesOf('<a href="x" ti|"')).toEqual(['href']);
  });
});
