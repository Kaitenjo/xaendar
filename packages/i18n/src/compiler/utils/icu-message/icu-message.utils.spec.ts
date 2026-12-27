import { describe, expect, it } from 'vitest';
import { fromIcuMessage, toIcuMessage } from './icu-message.utils';

describe('toIcuMessage', () => {
  it('doubles the apostrophes and quotes the characters of the syntax in the text, leaving the syntax as it is', () => {
    expect(toIcuMessage("{n, plural, =0 {all'{n}} one {<1>l'uso</1> \\{x\\}} other {a \\< b \\\\ c<2/>}}"))
      .toBe("{n, plural, =0 {all''{n}} one {<e1>l''uso</e1> '{'x'}'} other {a '<' b \\ c<e2/>}}");
  });

  it('quotes a # in a plural, where it would be the count, and not in a select', () => {
    expect(toIcuMessage('{n, plural, one {C#} other {{n} C#}}')).toBe("{n, plural, one {C'#'} other {{n} C'#'}}");
    expect(toIcuMessage('{kind, select, a {C#} other {}}')).toBe('{kind, select, a {C#} other {}}');
  });
});

describe('fromIcuMessage', () => {
  it('reads what a tool writes by the rules of ICU', () => {
    expect(fromIcuMessage("{n, plural, one {C''è # articolo} other {<e1>#</e1> d'uso, '{n} # d''uso'}}")).toBe("{n, plural, one {C'è {n} articolo} other {<1>{n}</1> d'uso, \\{n\\} # d'uso}}");
  });

  it('keeps a # out of a branch of a plural, and an apostrophe before one out of a plural', () => {
    expect(fromIcuMessage('{n, plural, # {a} other {b{#}}}')).toBe('{n, plural, # {a} other {b{#}}}');
    expect(fromIcuMessage("{kind, select, a {'#' #} other {b'}}")).toBe("{kind, select, a {'#' #} other {b\\}\\}");
  });

  it('keeps an apostrophe before an element, which quotes nothing', () => {
    expect(fromIcuMessage("{n, plural, one {l'<e1>uso dell'</e1>} other {# '<'1 '<'e1 all'<e12/>}}")).toBe("{n, plural, one {l'<1>uso dell'</1>} other {{n} \\<1 \\<e1 all'<12/>}}");
  });

  it('reads an element named by its number alone, as a tool may write it', () => {
    expect(fromIcuMessage("{kind, select, a {l'<1>uso</1>} other {<2/>}}")).toBe("{kind, select, a {l'<1>uso</1>} other {<2/>}}");
  });

  it('escapes the < of no tag and a \\, which are text', () => {
    expect(fromIcuMessage('{kind, select, a {1 < 2 \\ <1>x</1>} other {<}}')).toBe('{kind, select, a {1 \\< 2 \\\\ <1>x</1>} other {\\<}}');
  });

  it('reads a text no apostrophe closes to the end, as ICU does, and an apostrophe at the end as itself', () => {
    expect(fromIcuMessage("a '{b ''c")).toBe("a \\{b 'c");
    expect(fromIcuMessage("a'")).toBe("a'");
  });

  it('reads back what toIcuMessage writes, whatever the text', () => {
    for (const text of ["'", "''", "'\\{'", "\\{'\\}", "'\\{\\}''\\}'", "#'#", "'#\\<'", "\\\\'", '\\\\\\{', "{x}'", "'{x}''<1>'\\{</1>'", '<1/>#', "'\\<1", "'\\</1", '\\<e1>', '<em>', '\\\\<1>a</1>', '<12>a</12>e1']) {
      for (const message of [`{n, plural, one {${text}} other {${text}{n}${text}}}`, `{kind, select, a {${text}} other {${text}{n}${text}}}`]) {
        expect(fromIcuMessage(toIcuMessage(message))).toBe(message);
      }
    }
  });
});
