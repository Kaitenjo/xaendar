import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createCompilerHost, createProgram, createSourceFile, type Diagnostic, ScriptTarget, type SourceFile, type TypeChecker } from 'typescript';
import { describe, expect, it } from 'vitest';
import { describeCalledSignal, describeUncalledSignal, describeUncalledValue, locateConstraintError } from './uncalled-values.utils';

/**
 * The libraries of TypeScript, read once for all the programs.
 */
const libraries = new Map<string, SourceFile | undefined>();

/**
 * What `length` and `name` of a signal are, as `@xaendar/reactivity` declares it: the sentence they return is how the
 * compiler tells them.
 */
const UNCALLED = readFileSync(resolve(import.meta.dirname, '../../../../../reactivity/src/types/uncalled.type.ts'), 'utf8').replace('export type', 'type');

/**
 * What the errors TypeScript reports on a file as the type-check code of a template are described as.
 */
function describeErrors(code: string): Array<string | undefined> {
  return checkErrors(code, describeUncalledSignal);
}

/**
 * What the errors on the type inferred for the input of a component, `Choice<Name extends string, Row extends { id: number }>`,
 * underline, and are described as.
 */
function describeInferred(inputs: string, ...values: readonly string[]): Array<[string, string | undefined]> {
  const code = `interface Choice<Name extends string, Row extends { id: number }> { name: Name | undefined; other: Name; row: Row }
function __probe<P0, P1>(${inputs}): [P0, P1] { return null!; }
// @ts-ignore
const __probed = __probe(${values.join(', ')});
type __Probed = typeof __probed;
type __Instance = Choice<unknown[] extends __Probed[0][] ? any : __Probed[0], unknown[] extends __Probed[1][] ? any : __Probed[1]>;`;
  return checkErrors(code, (diagnostic, checker) => {
    const { file, start = 0, length = 0 } = locateConstraintError(diagnostic, checker);
    return [file!.text.slice(start, start + length), describeUncalledSignal(diagnostic, checker)];
  });
}

/**
 * What the errors TypeScript reports on a file as the type-check code of a template give.
 */
function checkErrors<Result>(code: string, describeError: (diagnostic: Diagnostic, checker: TypeChecker) => Result): Result[] {
  const text = `declare const root: { num: () => number, store(): { num: () => number }, on: () => boolean, label: () => string, user: { (): { name: string } | undefined, status(): string }, twice: (value: number) => number, each: <T>(list: number | Iterable<T>) => T, text: string };\ndeclare const __if12_num: () => number;\n${code}`;
  const host = createCompilerHost({});
  const { getSourceFile } = host;
  host.getSourceFile = (path, ...args) => {
    if (path === 'shim.ts') {
      return createSourceFile(path, text, ScriptTarget.ESNext);
    }

    const library = libraries.get(path) ?? getSourceFile(path, ...args);
    libraries.set(path, library);
    return library;
  };
  const program = createProgram(['shim.ts'], { strict: true, noEmit: true, types: [], target: ScriptTarget.ESNext }, host);
  return program.getSemanticDiagnostics().map(diagnostic => describeError(diagnostic, program.getTypeChecker()));
}

const uncalled = (name: string): string => `'${name}' is a signal or a function, not the value expected here: call it to read its value, ${name}().`;

describe('describeUncalledSignal', () => {
  it('names the signal to call, as the template writes it, where its value is expected', () => {
    const code = [
      '(root.num) satisfies number;',
      '(root.store().num) satisfies string | number;',
      '(__if12_num) satisfies number;',
      '((value: number) => value)(root.num);',
      '((value: number) => value)((root.num));',
      '({ size: root.num }) satisfies { size: number };',
      '((value: number) => value)(true ? root.num : root.num);',
      '({ size: (root.num) }) satisfies { size: number };',
      '({ size: true ? root.num : root.num }) satisfies { size: number };'
    ];

    expect(describeErrors(code.join('\n'))).toEqual([
      uncalled('num'), uncalled('store().num'), uncalled('num()'), uncalled('num'), uncalled('num'), uncalled('num'), uncalled('num'), uncalled('num'),
      'This expression is a signal or a function, not the value expected here: call it to read its value.'
    ]);
  });

  it('names the one an expression chooses, or a cast takes', () => {
    const code = [
      '(root.on() ? root.num : 0) satisfies number;',
      '(root.on() ? 1 : (root.on() ? 2 : root.store().num)) satisfies number;',
      '(root.num || 1) satisfies number;',
      '((undefined as number | undefined) ?? root.num) satisfies number;',
      '(root.on() && root.num) satisfies number | boolean;',
      'root.twice(root.on() ? root.num : 0);',
      'root.twice((root.on() ? 1 : root.num));',
      'root.each(root.on() ? root.num : []);',
      'root.num as number;',
      '(root.on() ? root.num : root.num) as 1;'
    ];

    // The value of `root.num || 1` is told as always true besides, which is not described here
    expect(describeErrors(code.join('\n')).filter(description => description !== undefined)).toEqual(code.map(line => uncalled(line.includes('store') ? 'store().num' : 'num')));
  });

  it('describes nothing when a choice or a cast takes none, or calling it would not solve the error', () => {
    const code = ['(root.on() ? root.num : 0) satisfies string;', '(root.on() ? root.twice : 0) satisfies number;', '(root.on() ? root.text : 0) satisfies number;', 'root.text as number;', 'root.num as string;', 'root.twice(root.on() ? root.text : 0);', 'root.twice(...([root.text] as [string]));', 'const missing: number = root.text;'];

    expect(describeErrors(code.join('\n'))).toEqual(code.map(() => undefined));
  });

  it('leaves the other errors of an expression choosing a signal, and a choice that fits as it is', () => {
    const code = ['(root.on() ? root.num : root.missing) satisfies number;', '(missing.id || root.num) as number;', '(root.on() ? root.num : true) satisfies number | (() => number);'];

    expect(describeErrors(code.join('\n'))).toEqual([undefined, undefined, undefined]);
  });

  it('describes nothing when the call does not give the value expected', () => {
    expect(describeErrors('(root.num) satisfies string;\n(1) satisfies string;')).toEqual([undefined, undefined]);
  });

  it('describes nothing for a hint on no file', () => {
    expect(describeUncalledSignal({ relatedInformation: [{ code: 6212, category: 3, messageText: '', file: undefined, start: undefined, length: undefined }], code: 1360, file: undefined, start: undefined, length: undefined }, {} as TypeChecker)).toBeUndefined();
  });
});

describe('describeUncalledSignal, for the length and the name of a signal', () => {
  /**
   * What the errors on a code reading two signals, `items` and `user`, are described as.
   */
  const describeProperties = (...code: readonly string[]): Array<string | undefined> => describeErrors(
    `${UNCALLED}\ndeclare const own: { items: Uncalled & (() => string[]), maybe?: Uncalled & (() => string[]), user: Uncalled & (() => { name: string }), total: number, nope: { length: () => 'other' } };\n${code.join('\n')}`
  );
  const property = (name: string, member: string, call = `${name}().${member}`): string => `'${name}' is a signal, whose ${member} is the one of a function: call it to read its value, ${call}.`;
  const length = property('own.items', 'length');
  const name = property('own.user', 'name');

  it('names the signal to call, wherever TypeScript puts the error', () => {
    expect(describeProperties(
      'own.items.length > 0;',
      'own.items.length === 0;',
      '2 * own.items.length;',
      'if (own.items.length) { }',
      'root.each(own.items.length);',
      'root.twice(own.items.length);',
      '(own.items.length) satisfies number;',
      '(root.on() ? own.items.length : 0) satisfies number;',
      '({ size: own.items.length }) satisfies { size: number };',
      'own.total = own.items.length;',
      'own.user.name.toUpperCase();',
      '(own.user.name) satisfies string;',
      'own.user.name();'
    )).toEqual([...new Array<string>(10).fill(length), name, name, name]);
  });

  it('keeps the optional chain, and names no signal an expression chooses', () => {
    expect(describeProperties('own.maybe?.length === 0;', '(root.on() ? own.items : own.items).length > 0;')).toEqual([
      property('own.maybe', 'length', 'own.maybe?.().length'),
      'This expression is a signal, whose length is the one of a function: call it to read its value.'
    ]);
  });

  it('follows the variables of the template, as far as the signal is told', () => {
    expect(describeProperties(
      'let size!: typeof __let0;',
      'size > 0;',
      'const __let0 = own.items.length;',
      'declare const given: Uncalled[\'length\'];',
      'given > 0;',
      '((given: Uncalled[\'length\']) => given > 0);'
    )).toEqual([length, undefined, undefined]);
  });

  it('names it on each case of a switch on it, and in the case itself', () => {
    expect(describeProperties(
      'const __switch0 = own.items.length;',
      'switch (__switch0) { case 0: case (1): }',
      'switch (own.total) { case own.items.length: case \'a\': }'
    )).toEqual([length, length, length, undefined]);
  });

  it('describes nothing for the same members of any other value', () => {
    expect(describeProperties('own.nope.length > 0;', 'root.num.length === \'\';', 'own.items().length === \'\';', 'own.items.size;')).toEqual([undefined, undefined, undefined, undefined]);
  });
});

describe('describeUncalledValue', () => {
  it('names the signal whose length is read, for a value with no error of TypeScript', () => {
    const code = `${UNCALLED}\ndeclare const own: { items: Uncalled & (() => string[]) };\nown.items.length satisfies never;`;
    expect(checkErrors(code, ({ file }, checker) => describeUncalledValue(file!.statements.at(-1)!, 'not the value expected here', checker)))
      .toEqual(['\'own.items\' is a signal, whose length is the one of a function: call it to read its value, own.items().length.']);
  });
});

describe('describeCalledSignal', () => {
  const describeCalled = (code: string): Array<string | undefined> => checkErrors(code, describeCalledSignal);

  it('names the signal to give without its call where the signal is expected', () => {
    const message = '\'user()\' is a value, not the signal or the function expected here: give it without calling it, user.';
    expect(describeCalled('(root.user()) satisfies { (): unknown; status(): string };')).toEqual([message]);
    expect(describeCalled('(root.on() ? root.user : root.user()) satisfies { (): unknown; status(): string };')).toEqual([message]);
    expect(describeCalled('declare const track: (user: { (): unknown; status(): string }) => void;\ntrack(root.user());')).toEqual([message]);
  });

  it('describes no other error', () => {
    expect(describeCalled('(root.num()) satisfies string;')).toEqual([undefined]);
    expect(describeCalled('(root.twice(1)) satisfies (value: number) => number;')).toEqual([undefined]);
    expect(describeCalled('(root.text) satisfies () => string;')).toEqual([undefined]);
    expect(describeCalled('root.missing;')).toEqual([undefined]);
  });
});

describe('locateConstraintError', () => {
  it('names the signal to call and underlines it, for the input whose type is inferred from it', () => {
    expect(describeInferred('name: P0 | undefined', '(root.store)')).toEqual([['(root.store)', undefined]]);
    expect(describeInferred('name: P0 | undefined', '(root.label)')).toEqual([['(root.label)', uncalled('label')]]);
    expect(describeInferred('name: P0 | undefined, row: P1', '(root.on() ? root.label : "/x")', '({ id: 1 })')).toEqual([['(root.on() ? root.label : "/x")', uncalled('label')]]);
  });

  it('underlines the value of another type, also the only one giving the type of a part of it', () => {
    expect(describeInferred('name: P0', '(root.num())')).toEqual([['(root.num())', undefined]]);
    expect(describeInferred('row: readonly P1[]', '([1, 2])')).toEqual([['([1, 2])', undefined]]);
  });

  it('leaves the error where it is when several values, or a branch, may give the type, and for a type written in the template', () => {
    const inferred = 'unknown[] extends __Probed[0][] ? any : __Probed[0]';
    expect(describeInferred('name: P0, other: P0', '(root.num())', '(root.num())')).toEqual([[inferred, undefined]]);
    expect(describeInferred('name: P0', '(() => { if (root.on()) { return (root.num()); } throw 0; })()')).toEqual([[inferred, undefined]]);
    expect(checkErrors('interface Choice<Name extends string> { name: Name }\ntype __Instance = Choice<number>;', (diagnostic, checker) => locateConstraintError(diagnostic, checker) === diagnostic)).toEqual([true]);
    expect(checkErrors('root.num satisfies number;', (diagnostic, checker) => locateConstraintError(diagnostic, checker) === diagnostic)).toEqual([true]);
  });
});
