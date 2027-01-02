import * as typescript from 'typescript';
import { describe, expect, it } from 'vitest';
import { findCodeMessages } from '../code-messages/code-messages.utils';
import { writeCodeLookup } from './code-lookup.utils';

/**
 * The code of the lookup of the only message of a module.
 */
const write = (body: string, name = '_translate', names?: Readonly<Record<string, string>>) => writeCodeLookup(findCodeMessages(`import { msg, msgPlural } from '@xaendar/i18n';\n${body}`, 'a.ts', typescript)[0], name, names);

describe('writeCodeLookup', () => {
  it('writes the id, the text and the interpolations, with the name the module calls the function by', () => {
    expect(write('msg`Hello, ${name}!`')).toBe('_translate("1p7tqbzkkar", ["Hello, ",["name"],"!"], [name])');
    expect(write('msg`Save`', '_t')).toBe('_t("1zsap8x3yrr", "Save")');
  });

  it('writes the name the build gives the message in place of its id', () => {
    expect(write('msg`Save`', '_t', { '1zsap8x3yrr': 'k3f' })).toBe('_t("k3f", "Save")');
    expect(write('msg`Save`', '_t', {})).toBe('_t("", "Save")');
  });

  it('writes a plural as the choice of its branch, its values read once', () => {
    expect(write('msgPlural(n(), { one: \'One\', other: `${n()} of ${$a}` }, { id: \'a\' })', '_translateChoice')).toBe('((_0, _1) => _translateChoice("a", [["n",0,{"one":"One","other":[["n"]," of ",["$a"]]}]], _0, { "n": () => _0, "$a": () => _1 }))(n(), $a)');
  });

  it('writes a list of expressions between parentheses, one value', () => {
    expect(write('msg({ id: \'a\' })`${a, b} x`')).toBe('_translate("a", [["INTERPOLATION"]," x"], [(a, b)])');
  });
});
