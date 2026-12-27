import { describe, expect, it } from 'vitest';
import { createRegistry } from '../../../extension/utils/create-registry/create-registry.utils';
import { fakeExtension } from '../../../testing/fake-extension/fake-extension.constant';
import { getKeywordRole, readKeyword } from './keyword-role.utils';

const registry = createRegistry([fakeExtension]);

describe('readKeyword', () => {
  it.each([
    ['followed by a space', '@if (a) { }', 'if'],
    ['followed by a tab', '@if\t(a) { }', 'if'],
    ['followed by a line break', '@else\n{ }', 'else'],
    ['nothing declares', '@fi (a) { }', 'fi']
  ])('reads a keyword %s', (_description, source, keyword) => {
    expect(readKeyword(source, 1)).toBe(keyword);
  });

  it.each([
    ['followed by no whitespace', '@if(a) { }'],
    ['ending the template', '@if'],
    ['missing', '@ (a) { }'],
    ['holding another character', '@if2 (a) { }'],
    ['written after the offset', '@@if (a) { }']
  ])('reads none when it is %s', (_description, source) => {
    expect(readKeyword(source, 1)).toBeUndefined();
  });
});

describe('getKeywordRole', () => {
  it.each([
    ['@if (a) { }', 'block'],
    ['@render row()', 'block'],
    ['@else { }', 'branch'],
    ['@let a = 1;', 'statement'],
    ['@fi (a) { }', undefined],
    ['@', undefined]
  ])('tells what the keyword of "%s" starts', (source, role) => {
    expect(getKeywordRole(source, 1)).toBe(role);
  });

  it('reads the keywords of the extensions, which are none without them', () => {
    expect(getKeywordRole('@shout (a) { }', 1, registry)).toBe('block');
    expect(getKeywordRole('@other { }', 1, registry)).toBe('branch');
    expect(getKeywordRole('@if (a) { }', 1, registry)).toBe('block');
    expect(getKeywordRole('@shout (a) { }', 1)).toBeUndefined();
  });
});
