import { createCompilerHost, createProgram, createSourceFile, ScriptTarget, type TypeChecker } from 'typescript';
import { describe, expect, it } from 'vitest';
import { describeUncalledSignal } from './uncalled-values.utils';

/**
 * What the errors TypeScript reports on a file as the type-check code of a template are described as.
 */
function describeErrors(code: string): Array<string | undefined> {
  const text = `declare const root: { num: () => number, store(): { num: () => number }, on: () => boolean, twice: (value: number) => number, each: <T>(list: number | Iterable<T>) => T, text: string };\ndeclare const __if12_num: () => number;\n${code}`;
  const host = createCompilerHost({});
  const { getSourceFile } = host;
  host.getSourceFile = (path, ...args) => path === 'shim.ts' ? createSourceFile(path, text, ScriptTarget.ESNext) : getSourceFile(path, ...args);
  const program = createProgram(['shim.ts'], { strict: true, noEmit: true, types: [], target: ScriptTarget.ESNext }, host);
  return program.getSemanticDiagnostics().map(diagnostic => describeUncalledSignal(diagnostic, program.getTypeChecker()));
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
  }, 60_000);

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
  }, 60_000);

  it('describes nothing when a choice or a cast takes none, or calling it would not solve the error', () => {
    const code = ['(root.on() ? root.num : 0) satisfies string;', '(root.on() ? root.twice : 0) satisfies number;', '(root.on() ? root.text : 0) satisfies number;', 'root.text as number;', 'root.num as string;', 'root.twice(root.on() ? root.text : 0);', 'root.twice(...([root.text] as [string]));', 'const missing: number = root.text;'];

    expect(describeErrors(code.join('\n'))).toEqual(code.map(() => undefined));
  }, 60_000);

  it('leaves the other errors of an expression choosing a signal, and a choice that fits as it is', () => {
    const code = ['(root.on() ? root.num : root.missing) satisfies number;', '(missing.id || root.num) as number;', '(root.on() ? root.num : true) satisfies number | (() => number);'];

    expect(describeErrors(code.join('\n'))).toEqual([undefined, undefined, undefined]);
  }, 60_000);

  it('describes nothing when the call does not give the value expected', () => {
    expect(describeErrors('(root.num) satisfies string;\n(1) satisfies string;')).toEqual([undefined, undefined]);
  }, 60_000);

  it('describes nothing for a hint on no file', () => {
    expect(describeUncalledSignal({ relatedInformation: [{ code: 6212, category: 3, messageText: '', file: undefined, start: undefined, length: undefined }], code: 1360, file: undefined, start: undefined, length: undefined }, {} as TypeChecker)).toBeUndefined();
  });
});
