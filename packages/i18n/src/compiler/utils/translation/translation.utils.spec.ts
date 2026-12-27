import { describe, expect, it } from 'vitest';
import { checkTranslation } from './translation.utils';

/**
 * Gives the kinds of the problems of a translation.
 */
const kinds = (source: string, translation: string) => checkTranslation(source, translation).map(({ kind }) => kind);

describe('checkTranslation', () => {
  describe('a text', () => {
    it('accepts a translation writing the placeholders and the elements of the source in any order, the elements nested otherwise', () => {
      expect(checkTranslation('Hello, {user}! <1>Open <2>it</2></1> <3/>', '<3/> <2>lo</2> <1>Apri</1>, {user} {user}!')).toEqual([]);
      expect(checkTranslation('Hello', 'Ciao \\{braces\\} # 100%')).toEqual([]);
    });

    it('reports a translation that is not in the format of the catalogs, with its column', () => {
      expect(checkTranslation('Hello', 'Ciao }')).toEqual([{ kind: 'syntax', message: expect.stringContaining('The translation is not valid at column 6'), column: 6 }]);
    });

    it('reports a source that is not in the format, which it cannot check against', () => {
      expect(checkTranslation('Hello }', 'Ciao')).toEqual([{ kind: 'source', message: expect.stringContaining('The source message cannot be checked against: The message is not valid at column 7') }]);
    });

    it('reports a placeholder the source does not write, naming the ones it does', () => {
      expect(checkTranslation('Hello, {user}!', 'Ciao, {nome}! {user}')).toEqual([{ kind: 'unknown-placeholder', message: expect.stringContaining('{nome} is no placeholder of the source ({user})'), column: 7 }]);
      expect(checkTranslation('Hello', 'Ciao {x}')).toEqual([{ kind: 'unknown-placeholder', message: expect.stringContaining('(it has none)'), column: 6 }]);
    });

    it('reports a placeholder of the source it leaves out', () => {
      expect(checkTranslation('Hello, {user}!', 'Ciao!')).toEqual([{ kind: 'missing-placeholder', message: expect.stringContaining('does not write {user}') }]);
    });

    it('reports an element the source does not write, and one it leaves out, empty or not', () => {
      expect(kinds('a <1>b</1>', 'a <1>b</1> <2>c</2>')).toEqual(['unknown-element']);
      expect(checkTranslation('a', 'a <2/>')[0].message).toContain('(it has none)');
      expect(checkTranslation('a <1>b</1> <2/>', 'a')).toEqual([
        { kind: 'missing-element', message: expect.stringContaining('<1>…</1>') },
        { kind: 'missing-element', message: expect.stringContaining('<2/>') }
      ]);
    });

    it('reports an element written twice, once, and one in the form the source does not give it', () => {
      expect(kinds('a <1>b</1>', '<1>b</1> <1>c</1> <1>d</1>')).toEqual(['repeated-element']);
      expect(kinds('a <1>b</1> <2/>', '<1/> <2>x</2>')).toEqual(['element-form', 'element-form']);
      expect(checkTranslation('a <1>b</1> <2/>', '<1/> <2>x</2>').map(({ message }) => message)).toEqual([
        expect.stringContaining('<1> holds content in the source: write <1>…</1>'),
        expect.stringContaining('<2> holds nothing in the source: write <2/>')
      ]);
    });

    it('reports a plural or select where the source has none', () => {
      expect(checkTranslation('Hello', '{n, plural, other {x}}')).toEqual([{ kind: 'structure', message: expect.stringContaining('The source is a text'), column: 1 }]);
    });
  });

  describe('a plural', () => {
    const source = '{count, plural, =0 {None} one {One} other {{count} items, <1>{total}</1>}}';

    it('accepts the branches of a language, categories the source does not write, and a placeholder in each', () => {
      const russian = '{count, plural, =0 {Нет} one {{count} штука} few {{count} штуки, <1>{total}</1>} many {{count} штук, <1>{total}</1>} other {{count} штуки, <1>{total}</1>}}';

      expect(checkTranslation(source, russian)).toEqual([]);
    });

    it('accepts dropped branches, and the selector written where the source does not write it', () => {
      expect(checkTranslation(source, '{count, plural, one {Un oggetto: {count}} other {Molti, <1>{total}</1>}}')).toEqual([]);
      expect(checkTranslation('{count, plural, other {Some <1>b</1>}}', '{count, plural, other {{count}: <1>x</1>}}')).toEqual([]);
    });

    it('accepts the exact value of the source written in another form', () => {
      expect(checkTranslation('{n, plural, =1 {a} other {b}}', '{n, plural, =1.0 {a} other {b}}')).toEqual([]);
    });

    it('reports a message that is not a plural, around which text is written, or another kind', () => {
      expect(kinds(source, 'Hello')).toEqual(['structure']);
      expect(checkTranslation(source, 'Hello')[0].message).toContain('{count, plural, … other {…}}');
      expect(checkTranslation(source, 'a {count, plural, other {x}}')[0]).toMatchObject({ kind: 'structure', column: 1, message: expect.stringContaining('write nothing outside') });
      expect(kinds(source, '{count, select, other {x}}')).toEqual(['structure']);
      expect(kinds(source, ' {count, plural, other {<1>x</1> {total}}} ')).toEqual([]);
    });

    it('reports another selector', () => {
      expect(checkTranslation(source, '{n, plural, other {x}}')).toEqual([{ kind: 'selector', message: expect.stringContaining('selects on {count}, not on {n}'), column: 1 }]);
    });

    it('reports a branch with no other', () => {
      expect(checkTranslation('{n, plural, one {a} other {b}}', '{n, plural, one {a}}')).toEqual([{ kind: 'missing-other', message: expect.stringContaining('add other {…}'), column: 1 }]);
    });

    it('reports a label that is neither a category nor an exact value, saying how the count is written', () => {
      const problems = checkTranslation(source, '{count, plural, =x {a} lots {b} =5 {c} other {d}}');

      expect(problems.map(({ kind }) => kind)).toEqual(['unknown-branch', 'unknown-branch', 'unknown-branch', 'missing-placeholder', 'missing-element']);
      expect(problems[0].message).toContain('"=x" is not a number');
      expect(problems[1].message).toContain('"lots" is not a plural category');
      expect(problems[2].message).toContain('The source writes no =5');
      expect(problems[1].message).toContain('the count is written {count}, a # is plain text');
    });

    it('reports each branch writing a # for the count, in an element too', () => {
      expect(checkTranslation('{count, plural, one {{count} item} other {{count} items}}', '{count, plural, one {# articolo} other {# articoli}}')).toEqual([
        { kind: 'missing-placeholder', message: 'The branch one writes a #, which is plain text: write {count} for the count', column: 17 },
        { kind: 'missing-placeholder', message: 'The branch other writes a #, which is plain text: write {count} for the count', column: 34 }
      ]);
      expect(kinds('{count, plural, one {An item} other {<1>{count}</1> items}}', '{count, plural, one {Un articolo} other {<1>#</1> articoli}}')).toEqual(['missing-placeholder']);
    });

    it('accepts a # that is text: beside the count, before a placeholder, at the end of a name, or in a source writing one', () => {
      expect(checkTranslation('{count, plural, one {A C sharp method} other {{count} methods}}', '{count, plural, one {Un metodo C#} other {{count} metodi}}')).toEqual([]);
      expect(checkTranslation('{count, plural, other {{count} methods}}', '{count, plural, other {{count} metodi, in C#}}')).toEqual([]);
      expect(checkTranslation('{count, plural, one {Order {id}} other {{count} orders}}', '{count, plural, one {Ordine #{id}} other {#{count}}}')).toEqual([]);
      expect(checkTranslation('{count, plural, one {A C# method} other {C# methods}}', '{count, plural, one {Un metodo C#} other {Metodi C#}}')).toEqual([]);
      expect(checkTranslation('{kind, select, a {One} other {Two}}', '{kind, select, a {# uno} other {# due}}')).toEqual([]);
    });

    it('reports the first apostrophe doubled as ICU writes it, after a letter, a placeholder or an element', () => {
      expect(checkTranslation('There is {count} item', "C''è {count} articolo dell''anno")).toEqual([
        { kind: 'doubled-apostrophe', message: "The translation writes '' for an apostrophe, which is plain text: write it once, the page shows both", column: 2 }
      ]);
      expect(kinds('{name} has it', "{name}''s")).toEqual(['doubled-apostrophe']);
      expect(kinds('<1>It</1> is', "<1>It</1>''s")).toEqual(['doubled-apostrophe']);
      expect(kinds('{count, plural, other {{count} hours}}', "{count, plural, other {{count} d''ore}}")).toEqual(['doubled-apostrophe']);
    });

    it('accepts two apostrophes that are text: after a number, or in a source writing them', () => {
      expect(checkTranslation('{size} inches, 5 inches', "{size}'', 5''")).toEqual([]);
      expect(checkTranslation("Write x=''", "Scrivi x='' o a''")).toEqual([]);
      expect(checkTranslation('To the {page}', "All'{page} dell'uso")).toEqual([]);
    });

    it('reports a branch written twice, an exact value in two forms included', () => {
      expect(kinds('{n, plural, =1 {a} other {b}}', '{n, plural, other {a} other {b}}')).toEqual(['duplicate-branch']);
      expect(kinds('{n, plural, =1 {a} other {b}}', '{n, plural, =1 {a} =1.0 {c} other {b}}')).toEqual(['duplicate-branch']);
    });

    it('reports an element written twice in a branch, or in none, and a placeholder missing from all of them', () => {
      expect(kinds(source, '{count, plural, other {<1>{total}</1> <1>{total}</1>}}')).toEqual(['repeated-element']);
      expect(kinds(source, '{count, plural, one {{count}} other {{count}}}')).toEqual(['missing-placeholder', 'missing-element']);
    });

    it('reports a placeholder the source does not write, once whatever the branches', () => {
      expect(kinds(source, '{count, plural, one {{x} <1>{total}</1>} other {{x} <1>{total}</1>}}')).toEqual(['unknown-placeholder']);
    });
  });

  describe('a select', () => {
    const source = '{gender, select, female {She} male {He} other {They}}';

    it('accepts the keys of the source, dropped ones left out, and other', () => {
      expect(checkTranslation(source, '{gender, select, female {Lei} other {Loro}}')).toEqual([]);
      expect(checkTranslation('{k, select, other {x}}', '{k, select, other {y}}')).toEqual([]);
    });

    it('reports a key the source does not write', () => {
      expect(checkTranslation(source, '{gender, select, female {a} other {b} unknown {c}}')).toEqual([{ kind: 'unknown-branch', message: expect.stringContaining('The source writes no key "unknown"'), column: 39 }]);
    });

    it('reports a select with no other, or a key twice', () => {
      expect(kinds(source, '{gender, select, female {a}}')).toEqual(['missing-other']);
      expect(checkTranslation(source, '{gender, select, female {a}}')[0].message).not.toContain('plural');
      expect(kinds(source, '{gender, select, female {a} female {b} other {c}}')).toEqual(['duplicate-branch']);
    });
  });
});
