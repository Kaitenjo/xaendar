import { describe, expect, it } from 'vitest';
import { findMisspelledName } from './misspelled-name.utils';

describe('findMisspelledName', () => {
  it('finds the name written with other hyphens or another case, before a closer one', () => {
    expect(findMisspelledName('user-name', ['userNames', 'userName'])).toBe('userName');
    expect(findMisspelledName('acceptcharset', ['accept-charset'], true)).toBe('accept-charset');
  });

  it('finds the closest name a mistake away, or two in a long one', () => {
    expect(['placehodler', 'tpye', 'titel', 'valu', 'nname', 'disablad'].map(name => findMisspelledName(name, ['placeholder', 'type', 'title', 'value', 'name', 'disabled']))).toEqual(['placeholder', 'type', 'title', 'value', 'name', 'disabled']);
    expect(findMisspelledName('autocompleate', ['autocompletes', 'autocomplete'])).toBe('autocomplete');
    expect(findMisspelledName('contenteditibel', ['contenteditable'])).toBe('contenteditable');
  });

  it('leaves alone another word', () => {
    expect(findMisspelledName('lane', ['lang'])).toBeUndefined();
    expect(findMisspelledName('ic', ['id', 'dir'])).toBeUndefined();
    expect(findMisspelledName('variant', ['variable', 'valid', 'various'])).toBeUndefined();
    expect(findMisspelledName('titel', ['title'], true)).toBeUndefined();
  });
});
