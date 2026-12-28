import { describe, expect, it } from 'vitest';
import type { CompilerExtension } from '../../../extension/types/compiler-extension.type';
import { checkModuleWith } from './check-module-with.utils';

const extension: CompilerExtension = {
  name: 'links',
  apiVersion: 1,
  checkModuleImports: ['@acme/links'],
  checkModule: ({ code }, { sourceFile, typescript, report }) => {
    if (code.includes('throw')) {
      throw new Error('broken');
    }

    sourceFile.forEachChild(node => {
      if (typescript.isExpressionStatement(node)) {
        report({ message: 'called', span: { start: node.getStart(), end: node.end }, severity: 'warning' });
      }
    });
  }
};

describe('checkModuleWith', () => {
  it('gives the problems the extensions find in a module', () => {
    expect(checkModuleWith([extension], { code: 'import { a } from \'@acme/links\';\na();', fileName: '/src/a.ts' })).toEqual([{ extension: 'links', message: 'called', span: { start: 33, end: 37 }, severity: 'warning' }]);
    expect(checkModuleWith([extension], { code: 'a();', fileName: '/src/a.ts' })).toEqual([]);
  });

  it('throws what a check throws', () => {
    expect(() => checkModuleWith([extension], { code: 'import \'@acme/links\'; throw 1;', fileName: '/src/a.ts' })).toThrow('broken');
  });
});
