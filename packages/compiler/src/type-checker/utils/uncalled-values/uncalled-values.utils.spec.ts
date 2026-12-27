import { createCompilerHost, createProgram, createSourceFile, type Diagnostic, ScriptTarget } from 'typescript';
import { describe, expect, it } from 'vitest';
import { describeUncalledSignal } from './uncalled-values.utils';

/**
 * The errors TypeScript reports on a file as the type-check code of a template.
 */
function check(code: string): readonly Diagnostic[] {
  const text = `declare const root: { num: () => number, store(): { num: () => number } };\ndeclare const __if12_num: () => number;\n${code}`;
  const host = createCompilerHost({});
  const { getSourceFile } = host;
  host.getSourceFile = (path, ...args) => path === 'shim.ts' ? createSourceFile(path, text, ScriptTarget.ESNext) : getSourceFile(path, ...args);
  return createProgram(['shim.ts'], { strict: true, noEmit: true, types: [], target: ScriptTarget.ESNext }, host).getSemanticDiagnostics();
}

const uncalled = (name: string): string => `'${name}' is a signal or a function, not the value expected here: call it to read its value, ${name}().`;

describe('describeUncalledSignal', () => {
  it('names the signal to call, as the template writes it, where its value is expected', () => {
    const code = [
      '(root.num) satisfies number;',
      '(root.store().num) satisfies string | number;',
      '(__if12_num) satisfies number;',
      '((value: number) => value)(root.num);',
      '({ size: root.num }) satisfies { size: number };',
      '(true ? root.num : root.num) satisfies number;'
    ];

    expect(check(code.join('\n')).map(describeUncalledSignal)).toEqual([
      uncalled('num'), uncalled('store().num'), uncalled('num()'), uncalled('num'), uncalled('num'),
      'This expression is a signal or a function, not the value expected here: call it to read its value.'
    ]);
  }, 60_000);

  it('describes nothing when the call does not give the value expected', () => {
    expect(check('(root.num) satisfies string;\n(1) satisfies string;').map(describeUncalledSignal)).toEqual([undefined, undefined]);
  }, 60_000);

  it('describes nothing for a hint on no file', () => {
    expect(describeUncalledSignal({ relatedInformation: [{ code: 6212, category: 3, messageText: '', file: undefined, start: undefined, length: undefined }] })).toBeUndefined();
  });
});
