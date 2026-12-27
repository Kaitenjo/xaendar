import { type BinaryExpression, createSourceFile } from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { getTemplateSpan, parseReservedHandler, readHandlerHead, validateExpression } from './expression-validator';

vi.mock('typescript', async importOriginal => {
  const actual = await importOriginal<typeof import('typescript')>();
  return { ...actual, createSourceFile: vi.fn(actual.createSourceFile) };
});

const capture = (fn: () => void): Error => {
  try {
    fn();
  } catch (err) {
    return err as Error;
  }

  throw new Error('Expected the expression to be rejected');
};

describe('validateExpression', () => {
  describe('permitted constructs', () => {
    it.each([
      // Literals
      ['string literal', '\'hello\''],
      ['numeric literal', '42'],
      ['bigint literal', '10n'],
      ['true keyword', 'true'],
      ['false keyword', 'false'],
      ['null keyword', 'null'],
      ['undefined', 'undefined'],
      // Identifiers and member access
      ['identifier', 'user'],
      ['property access', 'user.name'],
      ['element access', 'items[0]'],
      ['optional chaining', 'user?.name'],
      // Calls
      ['call expression', 'user.hasRole(\'admin\')'],
      ['call with spread argument', 'fn(...args)'],
      // Comparison
      ['loose equality', 'a == b'],
      ['strict equality', 'a === b'],
      ['loose inequality', 'a != b'],
      ['strict inequality', 'a !== b'],
      ['less than', 'a < b'],
      ['less than or equal', 'a <= b'],
      ['greater than', 'a > b'],
      ['greater than or equal', 'a >= b'],
      // Arithmetic
      ['addition', 'a + b'],
      ['subtraction', 'a - b'],
      ['multiplication', 'a * b'],
      ['division', 'a / b'],
      ['modulo', 'a % b'],
      ['exponentiation', 'a ** b'],
      // Logical
      ['logical and', 'a && b'],
      ['logical or', 'a || b'],
      ['nullish coalescing', 'a ?? b'],
      // Bitwise
      ['bitwise and', 'a & b'],
      ['bitwise or', 'a | b'],
      ['bitwise xor', 'a ^ b'],
      ['left shift', 'a << b'],
      ['right shift', 'a >> b'],
      ['unsigned right shift', 'a >>> b'],
      // instanceof / in
      ['instanceof', 'a instanceof B'],
      ['in operator', '\'k\' in obj'],
      // Unary
      ['logical not', '!a'],
      ['negation', '-a'],
      ['unary plus', '+a'],
      ['bitwise not', '~a'],
      ['typeof', 'typeof a'],
      ['void', 'void 0'],
      // Conditional and grouping
      ['ternary', 'a ? b : c'],
      ['parenthesised expression', '(a + b)'],
      // Template literals
      ['template with substitution', '`Hello ${name}!`'],
      ['template without substitution', '`Hello`'],
      ['template with multiple substitutions', '`${a} and ${b}`'],
      ['tagged template', 'tag`hello`'],
      // Collections
      ['array literal', '[1, 2, 3]'],
      ['array with spread', '[...items]'],
      ['object literal', '{ a: 1, b, ...rest }']
    ])('accepts %s', (_name, source) => {
      const { node } = validateExpression(source);
      expect(node).toBeDefined();
      expect(node.getText()).toBe(source);
    });
  });

  describe('prohibited constructs', () => {
    it('rejects await', () => {
      expect(() => validateExpression('await user.load()')).toThrow();
    });

    it('rejects yield', () => {
      expect(() => validateExpression('yield value')).toThrow();
    });

    it('rejects new', () => {
      expect(() => validateExpression('new Foo()')).toThrow();
    });

    it('rejects arrow functions', () => {
      expect(() => validateExpression('() => 1')).toThrow();
    });

    it('rejects function expressions', () => {
      expect(() => validateExpression('function () { return 1; }')).toThrow();
    });

    it('rejects simple assignments', () => {
      expect(() => validateExpression('a = b')).toThrow();
    });

    it('rejects compound assignments', () => {
      expect(() => validateExpression('a += b')).toThrow();
    });

    it.each(['a++', '++a', 'a--', '--a', 'pick(item++)'])('rejects "%s", which assigns', source => {
      expect(() => validateExpression(source)).toThrow('\'++\' and \'--\' are not allowed inside template expressions: they assign.');
    });

    it.each(['a ?? b || c', 'a || b ?? c', 'a && b ?? c', 'a ?? (b && c) ?? d || e'])('rejects "%s", mixing ?? with || or && without parentheses', source => {
      expect(() => validateExpression(source)).toThrow('\'??\' cannot share an operand with \'||\' or \'&&\' without parentheses');
    });

    it.each(['a ?? (b || c)', '(a || b) ?? c', 'a ?? b ?? c', 'a || b && c'])('accepts "%s"', source => {
      expect(() => validateExpression(source)).not.toThrow();
    });

    it('rejects a template literal tagged by an optional chain, accepting one tagged otherwise', () => {
      expect(() => validateExpression('a?.b`x`')).toThrow('An optional chain cannot tag a template literal');
      expect(() => validateExpression('a?.`x`')).toThrow('An optional chain cannot tag a template literal');
      expect(() => validateExpression('a?.b.c?.`x${1}`')).toThrow('An optional chain cannot tag a template literal');
      expect(() => validateExpression('a?.b!!`x`')).toThrow('An optional chain cannot tag a template literal');
      expect(() => validateExpression('a.b`x`')).not.toThrow();
      expect(() => validateExpression('a.b!`x`')).not.toThrow();
      expect(() => validateExpression('(a?.b)`x`')).not.toThrow();
      expect(() => validateExpression('a`${b?.c}`')).not.toThrow();
    });

    it.each(['({ a?: b })', 'f({ x: 1, a? })', '({ in a: b })', '({ x: 1, in a })'])('rejects "%s", whose member is written as the one of a type', source => {
      expect(() => validateExpression(source)).toThrow('A member of an object literal is its name and its value, or its name alone');
      expect(() => validateExpression('({ a: b ? c : d, b: e?.f, in: a in b, x })')).not.toThrow();
    });

    it.each(['({ __proto__: a, __proto__: b })', 'f({ __proto__: a, x: 1, "__proto__": b })', '({ __proto__, \'__proto__\': b })'])('rejects "%s", which sets the prototype twice', source => {
      expect(() => validateExpression(source)).toThrow("An object literal can set '__proto__' only once.");
    });

    it.each(['({ __proto__: a, x: 1 })', '({ __proto__: a, ...b })', '({ __proto__: { __proto__: a } })', '({ x: 1, x: 2 })'])('accepts "%s", which sets it once', source => {
      expect(() => validateExpression(source)).not.toThrow();
    });

    it.each(['String.raw`a\nb`', 'tag`a\\\r\nb`', 'tag`a${b}c\rd`', 'x + format`a ${b}\u2028\n`'])('rejects the tagged template %j, written on several lines, on the template', source => {
      const message = "A tagged template literal is written on one line in templates: the code generated from the template, indented line by line, cannot keep the line breaks its tag reads as written. Write them as \\n, or as ${'\\n'} where the tag reads the raw strings (String.raw).";
      const start = source.startsWith('x + ') ? 14 : 10;
      expect(() => validateExpression(source, 10)).toThrow(expect.objectContaining({ message, cause: { start, end: 10 + source.length } }));
    });

    it.each(['String.raw`a\\nb`', 'tag`a\u2028b`', 'tag`a\\\u2028b`', '`a\nb` + `c\\\nd`', 'tag // a comment\n`a`', 'String.raw`<b>${\n  x\n}</b>`', 'tag`a${x // a comment\n}b`', 'tag`a${`b\nc`}d`'])('accepts the template literal %j, untagged, or whose strings are written on one line', source => {
      expect(() => validateExpression(source)).not.toThrow();
    });

    it('rejects a disallowed node nested inside an allowed one', () => {
      expect(() => validateExpression('items.map(() => 1)')).toThrow();
    });

    it.each(['(value as Row).id', 'a + (b as number)', '[value as Row]', 'value as Row', 'format(...(values as Row[]))'])('rejects the cast of anything but an argument of a call, telling where a cast goes: %s', source => {
      expect(() => validateExpression(source)).toThrow('A cast with \'as\' only closes a whole interpolation or an argument of a call');
    });

    it('accepts the casts of the arguments of a call, whatever their type', () => {
      for (const source of ['format(value as Date)', 'pick?.(a, b as Map<string, { id: number }>)', 'show(format(value as unknown as Date))', 'log(value as const)']) {
        expect(() => validateExpression(source)).not.toThrow();
      }
    });
  });

  describe('single expression', () => {
    it.each(['a() + b()', 'a ? b : c', ' a ','a // comment', 'a /* comment */'])('accepts "%s"', source => {
      expect(() => validateExpression(source)).not.toThrow();
    });

    it.each([
      ['a b', 'b'],
      ['a; b', '; b'],
      ['a;', ';'],
      ['a, b', ', b'],
      ['a)', ')']
    ])('rejects "%s", having "%s" after the first expression', (source, rest) => {
      expect(() => validateExpression(source)).toThrow(`'${source}' must be a single expression, got '${rest}' after 'a'.`);
    });

    it.each([
      ['a ? b', '\':\' expected.', { start: 15, end: 15 }],
      ['a.', 'Identifier expected.', { start: 12, end: 12 }],
      ['foo(a b)', '\',\' expected.', { start: 16, end: 17 }],
      ['a[]', 'An element access expression should take an argument.', { start: 12, end: 12 }],
      ['f(a', '\')\' expected.', { start: 13, end: 13 }],
      ['08', 'Decimals with leading zeros are not allowed.', { start: 10, end: 12 }],
      ['\'abc', 'Unterminated string literal.', { start: 14, end: 14 }]
    ])('rejects "%s", which the parser of TypeScript only recovers', (source, error, cause) => {
      expect(() => validateExpression(source, 10)).toThrow(expect.objectContaining({ message: `'${source}' is not a valid expression: ${error}`, cause }));
    });

    it.each(['', '  ', '/* nothing */', '// nothing'])('rejects an empty expression "%s"', source => {
      expect(() => validateExpression(source, 10)).toThrow(expect.objectContaining({ message: 'Expected an expression.', cause: { start: 10, end: 10 + source.length } }));
    });

    it.each([
      ['row(, item)', { start: 14, end: 15 }],
      ['f(a, , b)', { start: 15, end: 16 }],
      ['a + ', { start: 13, end: 13 }]
    ])('rejects "%s", missing an expression the parser recovers by dropping it', (source, cause) => {
      expect(() => validateExpression(source, 10)).toThrow(expect.objectContaining({ message: `'${source.trim()}' misses an expression.`, cause }));
    });

    it('accepts a trailing comma after the last argument', () => {
      expect(() => validateExpression('[a, b].map(x, )')).not.toThrow();
    });
  });

  describe('template positions', () => {
    it('locates any node of an expression validated with its offset', () => {
      const { node } = validateExpression('user.name + 1', 10);

      expect(getTemplateSpan(node)).toEqual({ start: 10, end: 23 });
      expect(getTemplateSpan((node as BinaryExpression).left)).toEqual({ start: 10, end: 19 });
    });

    it('does not locate an expression validated without offset', () => {
      expect(getTemplateSpan(validateExpression('user').node)).toBeUndefined();
    });

    it('gives the span of a node another copy of the compiler validated, as the one of the language server for an extension', async () => {
      vi.resetModules();
      const copy = await import('./expression-validator');

      expect(copy.getTemplateSpan).not.toBe(getTemplateSpan);
      expect(copy.getTemplateSpan(validateExpression('user', 10).node)).toEqual({ start: 10, end: 14 });
    });

    it('carries the span of the disallowed node as the cause of the error', () => {
      const error = capture(() => validateExpression('a = 1', 4));

      expect(error.cause).toEqual({ start: 6, end: 7 });
    });

    it('carries the span of what follows the expression as the cause of the error', () => {
      const error = capture(() => validateExpression('a b ', 4));

      expect(error.message).toBe('\'a b\' must be a single expression, got \'b\' after \'a\'.');
      expect(error.cause).toEqual({ start: 6, end: 7 });
    });

    it('carries no span when the offset is not known', () => {
      expect(capture(() => validateExpression('a = 1')).cause).toBeUndefined();
    });
  });

  it.each([['this', 'this.label'], ['super', 'super.label']])('rejects %s, the members being read by their name', (keyword, source) => {
    const error = capture(() => validateExpression(`a + ${source}`, 4));

    expect(error.message).toBe(`'${keyword}' is not written in templates, which read the members of the component by their name, e.g. { label } or (click)="save()".`);
    expect(error.cause).toEqual({ start: 8, end: 8 + keyword.length });
  });

  describe('nesting', () => {
    const TOO_DEEP = 'The expression nests more than 256 operations, calls, accesses or groups into one another: split it with @let, or move it into a member of the component';

    it.each([
      ['accesses', (count: number) => `a${'.b'.repeat(count)}`, 0],
      ['groups', (count: number) => `${'('.repeat(count)}a${')'.repeat(count)}`, 256],
      ['operations', (count: number) => `${'a + '.repeat(count)}a`, 0],
      ['conditions', (count: number) => `${'a ? b : '.repeat(count)}c`, 255 * 'a ? b : '.length]
    ])('accepts nesting 256 %s, rejecting one more on the node nested deeper', (_description, nest, deepest) => {
      expect(() => validateExpression(nest(255), 4)).not.toThrow();

      const error = capture(() => validateExpression(nest(256), 4));
      expect(error.message).toBe(TOO_DEEP);
      expect(error.cause).toEqual(expect.objectContaining({ start: 4 + deepest }));
    });

    it('rejects again an expression nested too deeply after another one', () => {
      capture(() => validateExpression(`${'('.repeat(300)}a${')'.repeat(300)}`));

      expect(() => validateExpression(`${'('.repeat(255)}a${')'.repeat(255)}`)).not.toThrow();
    });

    it.each([
      ['groups', `${'('.repeat(20000)}a${')'.repeat(20000)}`],
      ['operations', `${'a + '.repeat(20000)}a`]
    ])('rejects nesting thousands of %s, which exhaust the stack of the parser, on the whole expression', (_description, source) => {
      const error = capture(() => validateExpression(source, 4));

      expect(error.message).toBe(TOO_DEEP);
      expect(error.cause).toEqual({ start: 4, end: 4 + source.length });
      expect(capture(() => validateExpression(source)).cause).toBeUndefined();
    });

    it.each([['b', 1], ['a + b', 256]])('rethrows the stack exhausted on %s, too short to nest that deep: what exhausted it was outside of it', (source, length) => {
      const exhausted = new RangeError('Maximum call stack size exceeded');
      vi.mocked(createSourceFile).mockImplementationOnce(() => {
        throw exhausted;
      });

      expect(capture(() => validateExpression(source.padEnd(length), 4))).toBe(exhausted);
    });

    it('rejects the stack exhausted on an expression long enough to nest that deep', () => {
      vi.mocked(createSourceFile).mockImplementationOnce(() => {
        throw new RangeError('Maximum call stack size exceeded');
      });

      const error = capture(() => validateExpression('a'.padEnd(257), 4));
      expect(error.message).toBe(TOO_DEEP);
      expect(error.cause).toEqual({ start: 4, end: 261 });
    });

    it('counts the types of the casts, which the stages after the parser walk too', () => {
      const cast = (count: number): string => `f(a as ${'('.repeat(count)}B${')'.repeat(count)})`;
      expect(() => validateExpression(cast(252), 4)).not.toThrow();

      const error = capture(() => validateExpression(cast(253), 4));
      expect(error.message).toBe(TOO_DEEP);
      // The call, the cast, 253 groups of the type and the reference to B: the name of B is nested too deep
      const start = 4 + 'f(a as '.length + 253;
      expect(error.cause).toEqual({ start, end: start + 1 });
    });

    it('rethrows an error of the parser of TypeScript other than the stack exhausted', () => {
      const failure = new TypeError('failure');
      vi.mocked(createSourceFile).mockImplementationOnce(() => {
        throw failure;
      });

      expect(capture(() => validateExpression('a'))).toBe(failure);
    });
  });
});

describe('parseReservedHandler', () => {
  it('reads a handler headed by a reserved word on this, its nodes located in the template', () => {
    const expression = parseReservedHandler('delete[kind]', 20)!;

    expect(expression.getText()).toBe('this.delete[kind]');
    expect(getTemplateSpan(expression)).toEqual({ start: 15, end: 32 });
    expect(parseReservedHandler('save[kind]', 20)).toBeUndefined();
    expect(parseReservedHandler('this.save', 20)).toBeUndefined();
  });

  it('throws the error of what starts with its receiver from the handler on, without a span when the handler is not located', () => {
    const read = (offset?: number) => {
      try {
        parseReservedHandler('delete.run++', offset);
      } catch (thrown) {
        return thrown as Error;
      }

      return undefined;
    };

    expect(read(20)).toMatchObject({ message: '\'++\' and \'--\' are not allowed inside template expressions: they assign.', cause: { start: 20, end: 32 } });
    expect(read()?.message).toBe('\'++\' and \'--\' are not allowed inside template expressions: they assign.');
    expect(read()?.cause).toBeUndefined();
  });
});

describe('parseReservedHandler: a handler nesting too deep', () => {
  const read = (handler: string, offset: number) => {
    try {
      parseReservedHandler(handler, offset);
    } catch (thrown) {
      return thrown as Error;
    }

    return undefined;
  };

  it.each([
    ['members', '.a'],
    ['keys', '[0]'],
    ['optional members', '?.a'],
    ['non-null assertions', '!']
  ])('locates the error of %s nested at the limit on the head of the handler, the receiver nested deepest not being written', (_description, member) => {
    const error = read(`delete${member.repeat(255)}`, 12);

    expect(error?.message).toContain('The expression nests more than 256 operations');
    expect(error?.cause).toEqual({ start: 12, end: 18 });
  });

  it('locates it on the head written after a comment and a line break, and inside the handler past the limit', () => {
    expect(read(`/* row */\n in${'.a'.repeat(255)}`, 30)?.cause).toEqual({ start: 41, end: 43 });

    const { start, end } = read(`delete${'.a'.repeat(256)}`, 12)!.cause as { start: number, end: number };
    expect(start).toBe(12);
    expect(end).toBeGreaterThan(start);
    expect(read(`delete${'.a'.repeat(254)}`, 12)).toBeUndefined();
  });
});

describe('readHandlerHead', () => {
  it('reads the name before the first member, key, non-null assertion or tagged template of a handler, and where it is written', () => {
    expect(readHandlerHead('save')).toEqual({ name: 'save', start: 0, end: 4 });
    expect(readHandlerHead('dialog.showModal')).toEqual({ name: 'dialog', start: 0, end: 6 });
    expect(readHandlerHead('dialog?.showModal')).toEqual({ name: 'dialog', start: 0, end: 6 });
    expect(readHandlerHead('handlers[kind]')).toEqual({ name: 'handlers', start: 0, end: 8 });
    expect(readHandlerHead('item!.select')).toEqual({ name: 'item', start: 0, end: 4 });
    expect(readHandlerHead('$event!.preventDefault')).toEqual({ name: '$event', start: 0, end: 6 });
    expect(readHandlerHead('delete!.run')).toEqual({ name: 'delete', start: 0, end: 6 });
    expect(readHandlerHead('type.set')).toEqual({ name: 'type', start: 0, end: 4 });
    expect(readHandlerHead('tag`a`.at')).toEqual({ name: 'tag', start: 0, end: 3 });
    expect(readHandlerHead('tag`a${b}c`.at')).toEqual({ name: 'tag', start: 0, end: 3 });
  });

  it('leaves out the comments and the whitespace around the head, read as the code reads it', () => {
    expect(readHandlerHead('item/* row */.select')).toEqual({ name: 'item', start: 0, end: 4 });
    expect(readHandlerHead('/* row */item.select')).toEqual({ name: 'item', start: 9, end: 13 });
    expect(readHandlerHead('item\n  .value.set')).toEqual({ name: 'item', start: 0, end: 4 });
    expect(readHandlerHead('delete /**/ ')).toEqual({ name: 'delete', start: 0, end: 6 });
    expect(readHandlerHead('\\u0069tem.select')).toEqual({ name: 'item', start: 0, end: 9 });
  });

  it('reads no head in a handler that does not start with a name it is called on', () => {
    expect(readHandlerHead('!save')).toBeUndefined();
    expect(readHandlerHead('-count')).toBeUndefined();
    expect(readHandlerHead('\'a\'.at')).toBeUndefined();
    expect(readHandlerHead('1..toFixed')).toBeUndefined();
    expect(readHandlerHead('[item][0].select')).toBeUndefined();
    expect(readHandlerHead('a+b')).toBeUndefined();
    expect(readHandlerHead('typeof/**/save')).toBeUndefined();
    expect(readHandlerHead('')).toBeUndefined();
    expect(readHandlerHead('/* nothing */')).toBeUndefined();
  });
});
