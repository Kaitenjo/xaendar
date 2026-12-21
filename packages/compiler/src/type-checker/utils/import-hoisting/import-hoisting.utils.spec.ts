import { describe, expect, it } from 'vitest';
import type { Line } from '../../types/line.type';
import { hoistImportTypes } from './import-hoisting.utils';

const span = { start: 0, end: 1 };

describe('hoistImportTypes', () => {
  it('returns the lines as they are when they reference no module', () => {
    const lines: Line[] = [{ text: 'function typeCheck() {' }, { text: '}' }];

    expect(hoistImportTypes(lines)).toBe(lines);
  });

  it('imports each module once, before the lines, and references it through its namespace', () => {
    const lines: Line[] = [
      { text: 'function typeCheck() {' },
      { text: '  x satisfies ReturnType<import(\'/src/a\').A[\'p\']>;' },
      { text: '  y satisfies (import(\'/src/a\').A[\'e\'] extends import(\'@xaendar/core\').Output<infer Value> ? Value : never);' },
      { text: '}' }
    ];

    expect(hoistImportTypes(lines).map(({ text }) => text)).toEqual([
      'import type * as __module0 from \'/src/a\';',
      'import type * as __module1 from \'@xaendar/core\';',
      'function typeCheck() {',
      '  x satisfies ReturnType<__module0.A[\'p\']>;',
      '  y satisfies (__module0.A[\'e\'] extends __module1.Output<infer Value> ? Value : never);',
      '}'
    ]);
  });

  it('imports a module whose path holds an escaped quote', () => {
    const lines: Line[] = [{ text: '  x satisfies import(\'/home/o\\\'brien/a\').A;' }];

    expect(hoistImportTypes(lines).map(({ text }) => text)).toEqual(['import type * as __module0 from \'/home/o\\\'brien/a\';', '  x satisfies __module0.A;']);
  });

  it.each([
    ['a string in single quotes', "  (root.log('import(\\'./nope\\')')) satisfies unknown;"],
    ['a string in double quotes', '  (root.log("import(\'./nope\')")) satisfies unknown;'],
    ['a string holding an escaped quote', '  (root.log("a\\" import(\'./nope\')")) satisfies unknown;'],
    ['a template literal', '  (root.log(`a\nimport(\'./nope\')`)) satisfies unknown;'],
    ['a template literal whose substitution holds a backtick', '  (root.log(`${"`"}import(\'./nope\')`)) satisfies unknown;'],
    ['a template literal after a comparison, whose substitution holds a >', '  (root.a < root.b ? `${root.c > root.d} import(\'./nope\')` : \'\') satisfies unknown;'],
    ['a block comment', '  (root.a /* import(\'./nope\') */) satisfies unknown;'],
    ['a line comment', '  (root.a) satisfies unknown; // import(\'./nope\')']
  ])('leaves the text of %s as it is, which is no type', (_description, text) => {
    const lines: Line[] = [{ text }];

    expect(hoistImportTypes(lines)).toBe(lines);
  });

  it.each([
    ['a member named import', '  (root.loader.import(\'./data\')) satisfies unknown;'],
    ['a member named import, read through an optional chain', '  (root.loader?.import(\'./data\')) satisfies unknown;'],
    ['a member named import, after whitespace and comments', '  (root.loader. /* a */ // b\n    import(\'./data\')) satisfies unknown;'],
    ['a member named import, after a no-break space', '  (root.loader.\u00a0import(\'./data\')) satisfies unknown;'],
    ['a name ending with import', '  (root.reimport(\'./data\'), root.my_import(\'./data\'), root.$import(\'./data\'), root.città̀import(\'./data\')) satisfies unknown;'],
    ['a name ending with import written with an escape', '  (root.\\u{72}import(\'./data\')) satisfies unknown;']
  ])('leaves the call of %s as it is, which is no type', (_description, text) => {
    const lines: Line[] = [{ text }];

    expect(hoistImportTypes(lines)).toBe(lines);
  });

  it('hoists the import() types following a keyword or a template literal, next to the call of a member named import', () => {
    const lines: Line[] = [{ text: '  (root.loader.import(\'./data\'), root.log(`${root.a}`) as import(\'/src/a\').A) satisfies typeof import(\'/src/b\').b | readonly import(\'/src/a\').A[];' }];

    expect(hoistImportTypes(lines).map(({ text }) => text)).toEqual([
      'import type * as __module0 from \'/src/a\';',
      'import type * as __module1 from \'/src/b\';',
      '  (root.loader.import(\'./data\'), root.log(`${root.a}`) as __module0.A) satisfies typeof __module1.b | readonly __module0.A[];'
    ]);
  });

  it('hoists the import() types following a spread or a comment, after a comparison and a member followed by a comment', () => {
    const lines: Line[] = [{ text: '  (root.a < root.b ? `${root.c > root.d}` : 0) satisfies [...import(\'/src/a\').Items] | import(\'/src/b\')./* b */B | /* c */ import(\'/src/a\').C;' }];

    expect(hoistImportTypes(lines).map(({ text }) => text)).toEqual([
      'import type * as __module0 from \'/src/a\';',
      'import type * as __module1 from \'/src/b\';',
      '  (root.a < root.b ? `${root.c > root.d}` : 0) satisfies [...__module0.Items] | __module1./* b */B | /* c */ __module0.C;'
    ]);
  });

  it('hoists the import() types following a comment whose text ends with a dot, which is no member', () => {
    const lines: Line[] = [{ text: '  x satisfies Map<string, // e.g.\n    import(\'/src/a\').A> | /* a. /* b */ import(\'/src/b\').B;' }];

    expect(hoistImportTypes(lines).map(({ text }) => text)).toEqual([
      'import type * as __module0 from \'/src/a\';',
      'import type * as __module1 from \'/src/b\';',
      '  x satisfies Map<string, // e.g.\n    __module0.A> | /* a. /* b */ __module1.B;'
    ]);
  });

  it('hoists the import() types written around a string and a comment', () => {
    const lines: Line[] = [{ text: '  (root.log("import(\'./nope\')") as import(\'/src/a\').A) satisfies /* import(\'./no\') */ import(\'/src/b\').B[\'it\'];' }];

    expect(hoistImportTypes(lines).map(({ text }) => text)).toEqual([
      'import type * as __module0 from \'/src/a\';',
      'import type * as __module1 from \'/src/b\';',
      '  (root.log("import(\'./nope\')") as __module0.A) satisfies /* import(\'./no\') */ __module1.B[\'it\'];'
    ]);
  });

  it('moves the mappings with the text they map, shortening the ones spanning a replaced import() type', () => {
    const text = 'f(a) satisfies import(\'/src/a\').A; g(b)';
    const lines: Line[] = [{
      text,
      mappings: [
        { columnStart: 2, columnEnd: 3, original: span },
        { columnStart: 15, columnEnd: 33, original: span },
        { columnStart: 37, columnEnd: 38, original: span }
      ]
    }];

    const [, hoisted] = hoistImportTypes(lines);

    expect(hoisted.text).toBe('f(a) satisfies __module0.A; g(b)');
    expect(hoisted.mappings!.map(({ columnStart, columnEnd }) => hoisted.text.slice(columnStart, columnEnd))).toEqual(['a', '__module0.A', 'b']);
  });

  it('keeps a line without mappings without them', () => {
    const [, hoisted] = hoistImportTypes([{ text: 'import(\'/src/a\').A;' }]);

    expect(hoisted).toEqual({ text: '__module0.A;' });
  });
});
