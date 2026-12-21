import { describe, expect, it } from 'vitest';
import { MessageSyntaxError } from '../../models/message-syntax-error/message-syntax-error.model';
import { parseMessage } from './message-parser.utils';

/**
 * Reads a message that is not valid and gives the error.
 */
function fail(text: string, id?: string): MessageSyntaxError {
  try {
    parseMessage(text, id);
  } catch (error) {
    return error as MessageSyntaxError;
  }

  throw new Error(`"${text}" is valid`);
}

describe('parseMessage', () => {
  it('reads a text, an empty one included', () => {
    expect(parseMessage('')).toEqual([]);
    expect(parseMessage('Hello # world')).toEqual([{ kind: 'text', value: 'Hello # world', column: 1 }]);
  });

  it('reads the escapes of the catalogs, merging the text around them', () => {
    expect(parseMessage('a \\{b\\} \\<c> \\\\')).toEqual([{ kind: 'text', value: 'a {b} <c> \\', column: 1 }]);
  });

  it('reads the placeholders of interpolations, whitespace around the name allowed', () => {
    expect(parseMessage('Hi {user_name}, { n }!')).toEqual([
      { kind: 'text', value: 'Hi ', column: 1 },
      { kind: 'argument', name: 'user_name', column: 4 },
      { kind: 'text', value: ', ', column: 15 },
      { kind: 'argument', name: 'n', column: 17 },
      { kind: 'text', value: '!', column: 22 }
    ]);
  });

  it('reads elements, nested ones and empty ones', () => {
    expect(parseMessage('<1>a <2>b</2><3/></1>')).toEqual([{
      kind: 'element',
      name: '1',
      empty: false,
      column: 1,
      children: [
        { kind: 'text', value: 'a ', column: 4 },
        { kind: 'element', name: '2', empty: false, column: 6, children: [{ kind: 'text', value: 'b', column: 9 }] },
        { kind: 'element', name: '3', empty: true, column: 14, children: [] }
      ]
    }]);
  });

  it('reads a plural with its branches, the ones holding placeholders and elements', () => {
    const [choice] = parseMessage('{count, plural, =0 {none} one {one} other {{count} items, <1>{total}</1>}}');

    expect(choice).toEqual({
      kind: 'plural',
      selector: 'count',
      column: 1,
      branches: [
        { selector: '=0', column: 17, nodes: [{ kind: 'text', value: 'none', column: 21 }] },
        { selector: 'one', column: 27, nodes: [{ kind: 'text', value: 'one', column: 32 }] },
        {
          selector: 'other',
          column: 37,
          nodes: [
            { kind: 'argument', name: 'count', column: 44 },
            { kind: 'text', value: ' items, ', column: 51 },
            { kind: 'element', name: '1', empty: false, column: 59, children: [{ kind: 'argument', name: 'total', column: 62 }] }
          ]
        }
      ]
    });
  });

  it('reads a select, with the whitespace the catalogs of translators have around its parts', () => {
    const [choice] = parseMessage('{ gender , select ,\n  female { She }\n  other {They} }');

    expect(choice).toMatchObject({ kind: 'select', selector: 'gender', branches: [{ selector: 'female', nodes: [{ value: ' She ' }] }, { selector: 'other', nodes: [{ value: 'They' }] }] });
  });

  it('reads text around a plural: what the message of a block never has, which the checks of a translation tell', () => {
    expect(parseMessage('a {n, plural, other {x}} b').map(({ kind }) => kind)).toEqual(['text', 'plural', 'text']);
  });

  it('reads an empty branch', () => {
    expect(parseMessage('{n, select, other {}}')).toMatchObject([{ branches: [{ selector: 'other', nodes: [] }] }]);
  });

  describe('errors', () => {
    it('name the message, the column and an example', () => {
      const error = fail('Hello }', 'home.hello');

      expect(error).toBeInstanceOf(MessageSyntaxError);
      expect(error.id).toBe('home.hello');
      expect(error.column).toBe(7);
      expect(error.message).toBe('The message "home.hello" is not valid at column 7: a } closes no placeholder. For example, write \\} for a closing brace in the text: use \\{braces\\}');
    });

    it.each<[string, string, number, string]>([
      ['a \\q', 'a \\ is followed by', 3, 'write \\\\ for a backslash'],
      ['a \\', 'a \\ is followed by', 3, 'write \\\\ for a backslash'],
      ['{}', 'a { holds no name', 1, '{user_name}'],
      ['{ a b}', '{a is followed by neither } nor a comma', 5, '{a}'],
      ['{a', '{a is followed by neither } nor a comma', 3, '{a}'],
      ['<1>{a, plural, other {x}}</1>', 'a plural or a select is written alone', 4, 'one {…}'],
      ['{n, plural, other {{m, select, other {x}}}}', 'a plural or a select is written alone', 20, 'one {…}'],
      ['{n, other, other {x}}', '"other" is neither plural nor select', 5, '{n, plural, one {…}'],
      ['{n, ', 'the type of the choice is missing', 5, '{n, plural,'],
      ['{n, plural}', 'a plural needs a comma and its branches', 11, '{n, plural, other {…}}'],
      ['{n, plural, one}', 'the branch one needs its message between braces', 16, 'the count is written {n}, a # is plain text'],
      ['{n, plural, one {x', 'the branch one is not closed', 13, 'one {…}: close it with a }'],
      ['{n, plural, one {x}', 'the plural of n is not closed', 20, '{n, plural, one {…}'],
      ['{n, select, <1/> {x}}', 'a branch of a select starts with its label, not with "<"', 13, '{n, select, female {…}'],
      ['<1>a', '<1> is not closed', 1, '<1>…</1>'],
      ['<1>a</2>', '<1> is closed by another tag', 5, '<1>…</1>'],
      ['</1>', 'a closing tag closes no element', 1, '<1>…</1>'],
      ['a </1>', 'a closing tag closes no element', 3, '<1>…</1>'],
      ['1 < 2', 'a < starts no tag', 3, '1 \\< 2'],
      ['<a>x</a> <1', 'the tag <1 is not closed with a >', 10, '<1>…</1> or <1/>']
    ])('are raised for %j: %s', (text, problem, column, example) => {
      const error = fail(text);

      expect(error.detail).toContain(problem);
      expect(error.detail).toContain(example);
      expect(error.column).toBe(column);
    });
  });
});
