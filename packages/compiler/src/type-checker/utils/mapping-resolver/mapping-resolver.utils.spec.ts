import { describe, expect, it } from 'vitest';
import { findTemplateMapping, resolveShimPosition, resolveTemplateSpan, toTemplateMessage } from './mapping-resolver.utils';

const first = { start: 0, end: 5 };
const second = { start: 10, end: 15 };
const table = new Map([[2, [
  { columnStart: 0, columnEnd: 5, original: first },
  { columnStart: 10, columnEnd: 15, original: second }
]]]);

// `{ foo + bar }` (offsets 2-11) type-checked as `root.foo + root.bar;`
const expression = { start: 2, end: 11 };
const foo = { start: 2, end: 5 };
const plus = { start: 5, end: 8 };
const bar = { start: 8, end: 11 };
const fineTable = new Map([[1, [
  { columnStart: 2, columnEnd: 23, original: expression },
  { columnStart: 7, columnEnd: 10, original: foo },
  { columnStart: 10, columnEnd: 13, original: plus },
  { columnStart: 18, columnEnd: 21, original: bar }
]]]);

describe('resolveTemplateSpan', () => {
  it('returns undefined for a line without mappings', () => {
    expect(resolveTemplateSpan(table, { line: 0, character: 0 })).toBeUndefined();
  });

  it('returns the span of the mapping containing the position', () => {
    expect(resolveTemplateSpan(table, { line: 2, character: 12 })).toBe(second);
  });

  it('returns the span of the narrowest mapping containing the position', () => {
    expect(resolveTemplateSpan(fineTable, { line: 1, character: 19 })).toBe(bar);
    expect(resolveTemplateSpan(fineTable, { line: 1, character: 15 })).toBe(expression);
  });

  it('returns the span of the narrowest mapping containing the columns starting at the position', () => {
    expect(resolveTemplateSpan(fineTable, { line: 1, character: 7 }, 3)).toEqual(foo);
    expect(resolveTemplateSpan(fineTable, { line: 1, character: 7 }, 8)).toBe(expression);
  });

  it('returns the part of a mapping copying the template the columns starting at the position cover', () => {
    expect(resolveTemplateSpan(table, { line: 2, character: 12 }, 2)).toEqual({ start: 12, end: 14 });
    expect(resolveTemplateSpan(table, { line: 2, character: 12 }, 20)).toEqual({ start: 12, end: 15 });
  });

  it('falls back to the closest mapping when the position is outside every range', () => {
    expect(resolveTemplateSpan(table, { line: 2, character: 7 })).toBe(first);
    expect(resolveTemplateSpan(table, { line: 2, character: 9 })).toBe(second);
  });
});

describe('findTemplateMapping', () => {
  it('returns the narrowest mapping containing the position', () => {
    expect(findTemplateMapping(fineTable, { line: 1, character: 8 })?.original).toBe(foo);
  });

  it('returns undefined when no mapping contains the position', () => {
    expect(findTemplateMapping(fineTable, { line: 1, character: 0 })).toBeUndefined();
    expect(findTemplateMapping(fineTable, { line: 5, character: 0 })).toBeUndefined();
  });

  it('returns the narrowest mapping containing the columns starting at the position, or the narrowest containing it', () => {
    // `root.foo`, whole, starts at column 2
    expect(findTemplateMapping(fineTable, { line: 1, character: 7 }, 3)?.original).toBe(foo);
    expect(findTemplateMapping(fineTable, { line: 1, character: 7 }, 6)?.original).toBe(expression);
    // Past every mapping
    expect(findTemplateMapping(fineTable, { line: 1, character: 7 }, 30)?.original).toBe(foo);
  });

  it('returns the narrowest mapping going on in the next line for what goes on there', () => {
    const call = { start: 2, end: 30 };
    const argument = { start: 4, end: 29 };
    const split = new Map([[0, [
      { columnStart: 0, columnEnd: 12, original: call, continues: true },
      { columnStart: 5, columnEnd: 12, original: argument, continues: true },
      { columnStart: 5, columnEnd: 6, original: first }
    ]]]);

    expect(findTemplateMapping(split, { line: 0, character: 5 }, 40)?.original).toBe(argument);
    expect(findTemplateMapping(split, { line: 0, character: 5 }, 1)?.original).toBe(first);
  });

  it('prefers, of two mappings covering as many columns, the one covering fewer characters of the template', () => {
    const access = { start: 4, end: 9 };
    const binding = { start: 0, end: 12 };
    const tied = new Map([[0, [
      { columnStart: 0, columnEnd: 10, original: binding },
      { columnStart: 0, columnEnd: 10, original: access },
      { columnStart: 0, columnEnd: 10, original: binding }
    ]]]);

    expect(findTemplateMapping(tied, { line: 0, character: 0 })?.original).toBe(access);
    expect(findTemplateMapping(tied, { line: 0, character: 0 }, 10)?.original).toBe(access);
  });
});

describe('toTemplateMessage', () => {
  it('drops the root. the shim reads the members through, as the template names them', () => {
    expect(toTemplateMessage('\'root.maybe\' is possibly \'null\'.')).toBe('\'maybe\' is possibly \'null\'.');
    expect(toTemplateMessage('\'root.a + root.città\' and root.$b')).toBe('\'a + città\' and $b');
    // A member named root keeps its name, and a property or a string named so is left as it is
    expect(toTemplateMessage('\'root.root.inner\' is possibly \'null\'.')).toBe('\'root.inner\' is possibly \'null\'.');
    expect(toTemplateMessage('\'item.root.x\', \'xroot.y\', \'$root.z\' and \'"root.w"\'')).toBe('\'item.root.x\', \'xroot.y\', \'$root.z\' and \'"root.w"\'');
    expect(toTemplateMessage('root. or root.1')).toBe('root. or root.1');
  });

  it('writes the value of a narrowed signal as the call of the signal', () => {
    expect(toTemplateMessage('\'__if12_user.address\' and \'__await3_$ordini.città\' are possibly \'null\'.')).toBe('\'user().address\' and \'$ordini().città\' are possibly \'null\'.');
    expect(toTemplateMessage('\'item.__if12_user\', \'__if_user\' and \'"__if12_user"\'')).toBe('\'item.__if12_user\', \'__if_user\' and \'"__if12_user"\'');
  });

  it('writes the value of a signal an object holds, and of one an expression or a @switch reads, as its call', () => {
    expect(toTemplateMessage('\'__if12_store·user\', \'__read_user.name\' and \'__switch3_shape\'')).toBe('\'store.user()\', \'user().name\' and \'shape()\'');
  });

  it('copies a string literal type as it is, the static value of an input', () => {
    expect(toTemplateMessage('Type \'"see root.config"\' does not satisfy the expected type \'"a" | "b"\'.'))
      .toBe('Type \'"see root.config"\' does not satisfy the expected type \'"a" | "b"\'.');
    // An escaped quote does not end the literal, nor does an escaped backslash start another one
    expect(toTemplateMessage('\'"a \\" root.b"\' and \'"c\\\\" root.d\'')).toBe('\'"a \\" root.b"\' and \'"c\\\\" d\'');
    // Between the literals, the members are named as the template does
    expect(toTemplateMessage('\'root.size\' is not \'"root.x"\' nor \'root.maybe\', possibly \'null\'.'))
      .toBe('\'size\' is not \'"root.x"\' nor \'maybe\', possibly \'null\'.');
    // A literal left open goes on to the end of the message
    expect(toTemplateMessage('\'root.a\' "root.b')).toBe('\'a\' "root.b');
  });
});

describe('resolveShimPosition', () => {
  it('converts an offset through the narrowest one to one mapping containing it', () => {
    expect(resolveShimPosition(fineTable, 9)).toEqual({ line: 1, character: 19 });
    expect(resolveShimPosition(fineTable, 3)).toEqual({ line: 1, character: 8 });
  });

  it('converts an offset at the end of a mapping, preferring a mapping containing it strictly', () => {
    expect(resolveShimPosition(fineTable, 11)).toEqual({ line: 1, character: 21 });
    // 5 ends `foo` and starts ` + `
    expect(resolveShimPosition(fineTable, 5)).toEqual({ line: 1, character: 10 });
  });

  it('prefers the narrowest mapping among those containing the offset strictly', () => {
    const nested = new Map([[0, [
      { columnStart: 0, columnEnd: 4, original: { start: 0, end: 4 } },
      { columnStart: 6, columnEnd: 8, original: { start: 1, end: 3 } }
    ]], [1, [
      { columnStart: 0, columnEnd: 4, original: { start: 0, end: 4 } },
      // Ends at the offset: it doesn't contain it strictly
      { columnStart: 10, columnEnd: 11, original: { start: 1, end: 2 } }
    ]]]);

    expect(resolveShimPosition(nested, 2)).toEqual({ line: 0, character: 7 });
  });

  it('ignores the mappings not copying the template one to one', () => {
    expect(resolveShimPosition(new Map([[0, [{ columnStart: 0, columnEnd: 10, original: { start: 0, end: 4 } }]]]), 2)).toBeUndefined();
  });

  it('returns undefined for an offset outside every mapping', () => {
    expect(resolveShimPosition(fineTable, 0)).toBeUndefined();
  });
});
