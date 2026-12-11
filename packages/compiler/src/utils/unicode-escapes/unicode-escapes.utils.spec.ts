import { describe, expect, it } from 'vitest';
import { readUnicodeEscapes } from './unicode-escapes.utils';

describe('readUnicodeEscapes', () => {
  it.each([
    ['\\u0069tem.select', 'item.select'],
    ['\\u{69}tem.select', 'item.select'],
    ['\\u{000069}tem', 'item'],
    ['\\u0024event.preventDefault', '$event.preventDefault'],
    ['handlers[\\u0069tem.kind]', 'handlers[item.kind]'],
    ['it\\u0065\\u006D', 'item'],
    ['\\u{1F600}', '\u{1F600}'],
    ['labels[\'\\u0041\']', 'labels[\'A\']']
  ])('writes the escapes of %s as their characters', (text, expected) => {
    expect(readUnicodeEscapes(text)).toBe(expected);
  });

  it.each([
    ['item.select'],
    ['paths[\'C:\\\\users\']'],
    ['\\u006'],
    ['\\u{}'],
    ['\\u{110000}'],
    ['\\x69tem']
  ])('leaves %s as it is, which holds no escape standing for a character', text => {
    expect(readUnicodeEscapes(text)).toBe(text);
  });
});
