import { describe, expect, it } from 'vitest';
import { PlaceholderNames } from './placeholder-names.model';

describe('PlaceholderNames', () => {
  it('names a chain of members after it and any other expression INTERPOLATION', () => {
    const names = new PlaceholderNames();

    expect(names.nameOf('user.name')).toEqual({ name: 'user_name', added: true });
    expect(names.nameOf('a + b')).toEqual({ name: 'INTERPOLATION', added: true });
  });

  it('gives the same expression the same name, whitespace not counting, and numbers the names others take', () => {
    const names = new PlaceholderNames();

    expect(names.nameOf('a . b').name).toBe('a_b');
    expect(names.nameOf('a.b')).toEqual({ name: 'a_b', added: false });
    expect(names.nameOf('x + 1').name).toBe('INTERPOLATION');
    expect(names.nameOf('x + 2').name).toBe('INTERPOLATION_1');
    expect(names.nameOf('x + 3').name).toBe('INTERPOLATION_2');
    expect(names.nameOf('x+1')).toEqual({ name: 'INTERPOLATION', added: false });
  });
});
