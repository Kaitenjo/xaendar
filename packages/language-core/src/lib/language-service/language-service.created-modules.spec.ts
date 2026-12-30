import { flattenDiagnosticMessageText, type Program } from 'typescript';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixtureProject } from '../testing/fixture-project/fixture-project.utils';
import type { FixtureProject } from '../types/fixture-project.type';
import { loadTsConfig } from '../utils/compiler-options/compiler-options.utils';
import { startDiskReads } from '../utils/disk-reads/disk-reads.utils';
import { disposeProjectLanguageServices, getProjectLanguageService, type ProjectLanguageService, resolveModulesAgain } from './language-service';

const TIMEOUT = 60_000;
let project: FixtureProject;
let service: ProjectLanguageService;

/**
 * Writes the shim of a component, as compiling the component again does: the shim it had is removed first.
 *
 * @param text - The text of the shim.
 */
const compile = (text: string): void => {
  service.removeVirtualFile(project.path('src/card.ts'));
  service.upsertVirtualFile(project.path('src/card.ts'), text);
};

/**
 * Checks the shim.
 *
 * @returns The program checked and the errors of the shim.
 */
const check = (): { readonly program: Program, readonly errors: readonly string[] } => {
  const { options, fileNames } = loadTsConfig(project.root);
  const languageService = service.getLanguageService(options, fileNames);
  const errors = languageService.getSemanticDiagnostics(project.path('src/card.ts')).map(({ messageText }) => flattenDiagnosticMessageText(messageText, '\n'));
  return { program: languageService.getProgram()!, errors };
};

beforeEach(() => {
  project = createFixtureProject();
  project.write('tsconfig.json', JSON.stringify({ compilerOptions: { strict: true, module: 'esnext', moduleResolution: 'bundler', noEmit: true, types: [], lib: ['es2022'] }, include: ['src/main.ts'] }));
  project.write('src/main.ts', 'export {};\n');
  service = getProjectLanguageService(project.path('tsconfig.json'));
});

afterEach(() => {
  disposeProjectLanguageServices();
  project.dispose();
});

describe('ProjectLanguageService with the real files cached', () => {
  beforeEach(() => {
    service.cacheRealFiles();
  });

  it('finds a module created after a shim importing it was checked, whether or not the shim is written again', () => {
    const shim = 'import { format } from \'./format\';\nexport const text: string = format(1);\n';
    compile(shim);
    expect(check().errors).toEqual(['Cannot find module \'./format\' or its corresponding type declarations.']);

    project.write('src/other.ts', 'export {};\n');
    service.invalidateRealFiles();
    compile(shim);
    expect(check().errors).toHaveLength(1);

    project.write('src/format.ts', 'export const format = (value: number): string => String(value);\n');
    service.invalidateRealFiles();
    expect(check().errors).toEqual([]);
    compile(shim);
    expect(check().errors).toEqual([]);
  }, TIMEOUT);

  it('finds the types a package is given after a shim importing it was checked', () => {
    project.write('node_modules/plain/package.json', JSON.stringify({ name: 'plain', version: '1.0.0', main: './index.js' }));
    project.write('node_modules/plain/index.js', 'exports.size = 1;\n');
    const shim = 'import { size } from \'plain\';\nexport const text: string = size;\n';
    compile(shim);
    expect(check().errors).toEqual([expect.stringContaining('Could not find a declaration file for module \'plain\'')]);

    project.write('node_modules/@types/plain/index.d.ts', 'export declare const size: number;\n');
    service.invalidateRealFiles();
    compile(shim);
    expect(check().errors).toEqual(['Type \'number\' is not assignable to type \'string\'.']);
  }, TIMEOUT);

  it('keeps the program of a shim written again with the same text, an import found nowhere too', () => {
    const shim = 'import { format } from \'./format\';\nexport const text: string = format(1);\n';
    service.upsertVirtualFile(project.path('src/badge.ts'), 'export const size: number = 1;\n');
    compile(shim);
    const { program, errors } = check();
    compile(shim);
    const again = check();

    expect(again.program).toBe(program);
    expect(again.errors).toEqual(errors);
  }, TIMEOUT);
});

describe('resolveModulesAgain()', () => {
  it('finds the package installed after a file importing it was checked, resolving the modules again once', () => {
    compile('import { size } from \'plain\';\nexport const text: string = size;\n');
    expect(check().errors).toEqual([expect.stringContaining('Cannot find module \'plain\'')]);

    project.write('node_modules/plain/index.d.ts', 'export declare const size: number;\n');
    startDiskReads();
    expect(check().errors).toEqual([expect.stringContaining('Cannot find module \'plain\'')]);

    resolveModulesAgain();
    const { program, errors } = check();
    expect(errors).toEqual(['Type \'number\' is not assignable to type \'string\'.']);

    startDiskReads();
    expect(check().program).toBe(program);
  }, TIMEOUT);
});
