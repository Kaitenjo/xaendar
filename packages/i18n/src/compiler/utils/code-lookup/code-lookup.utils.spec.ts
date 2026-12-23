import * as typescript from 'typescript';
import { describe, expect, it } from 'vitest';
import { findCodeMessages } from '../code-messages/code-messages.utils';
import { writeCodeLookup } from './code-lookup.utils';

/**
 * The code of the lookup of the only message of a module.
 */
const write = (body: string, name = '_translateExact') => writeCodeLookup(findCodeMessages(`import { msg } from '@xaendar/i18n';\n${body}`, 'a.ts', typescript)[0], name);

describe('writeCodeLookup', () => {
  it('writes the id, the text and the interpolations, with the name the module calls the function by', () => {
    expect(write('msg`Hello, ${name}!`')).toBe('_translateExact("1p7tqbzkkar", ["Hello, ",["name"],"!"], [name])');
    expect(write('msg`Save`', '_t')).toBe('_t("1zsap8x3yrr", "Save")');
  });

  it('writes a list of expressions between parentheses, one value', () => {
    expect(write('msg({ id: \'a\' })`${a, b} x`')).toBe('_translateExact("a", [["INTERPOLATION"]," x"], [(a, b)])');
  });
});
