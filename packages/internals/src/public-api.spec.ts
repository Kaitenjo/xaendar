import { resolve } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

it('type-checks without the types of the DOM, as the packages for Node importing it do', () => {
  const program = ts.createProgram([resolve(import.meta.dirname, 'public-api.ts')], {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ['lib.esnext.d.ts'],
    types: ['node'],
    strict: true,
    noEmit: true,
    skipLibCheck: true
  });

  expect(ts.getPreEmitDiagnostics(program).map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, '\n'))).toEqual([]);
});
