import { mkdirSync, symlinkSync } from 'node:fs';
import { dirname } from 'node:path';
import { flattenDiagnosticMessageText } from 'typescript';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFixtureProject } from '../testing/fixture-project/fixture-project.utils';
import type { FixtureProject } from '../types/fixture-project.type';
import { loadTsConfig } from '../utils/compiler-options/compiler-options.utils';
import { disposeProjectLanguageServices, getProjectLanguageService } from './language-service';

const TIMEOUT = 60_000;
let project: FixtureProject;

/**
 * Links a folder of `node_modules` to the one of a package in `.pnpm`, as pnpm does.
 *
 * @param path - The path of the link in the project.
 * @param target - The path of the folder in the project.
 */
const link = (path: string, target: string): void => {
  mkdirSync(dirname(project.path(path)), { recursive: true });
  symlinkSync(project.path(target), project.path(path), 'junction');
};

beforeAll(() => {
  project = createFixtureProject();
  project.write('package.json', JSON.stringify({ name: 'app', dependencies: { signals: '1.0.0', http: '1.0.0' } }));
  project.write('tsconfig.json', JSON.stringify({ compilerOptions: { strict: true, module: 'esnext', moduleResolution: 'bundler', noEmit: true, declaration: true, types: [] }, include: ['src/users.ts'] }));
  const signals = 'node_modules/.pnpm/signals@1.0.0/node_modules/signals';
  project.write(`${signals}/package.json`, JSON.stringify({ name: 'signals', version: '1.0.0', types: './index.d.ts' }));
  project.write(`${signals}/index.d.ts`, 'export declare class Resource<Type> { readonly value: Type; }\n');
  const http = 'node_modules/.pnpm/http@1.0.0/node_modules/http';
  project.write(`${http}/package.json`, JSON.stringify({ name: 'http', version: '1.0.0', types: './index.d.ts', dependencies: { signals: '1.0.0' } }));
  project.write(`${http}/index.d.ts`, 'import type { Resource } from \'signals\';\nexport declare function httpResource<Type>(url: string): Resource<Type>;\n');
  link('node_modules/.pnpm/http@1.0.0/node_modules/signals', signals);
  link('node_modules/signals', signals);
  link('node_modules/http', http);
  project.write('src/users.ts', 'import { httpResource } from \'http\';\nexport class Users { public readonly users = httpResource<string[]>(\'/users\'); }\n');
});

afterAll(() => {
  disposeProjectLanguageServices();
  project.dispose();
});

describe('ProjectLanguageService with the packages linked by pnpm', () => {
  it.each([
    { name: 'reading the files at every request', cached: false },
    { name: 'with the real files cached, as in the build', cached: true }
  ])('names the type of a field inferred from a package of the project that the file does not import, $name', ({ cached }) => {
    const service = getProjectLanguageService(project.path(`${cached}/tsconfig.json`));
    if (cached) {
      service.cacheRealFiles();
    }

    const { options, fileNames } = loadTsConfig(project.root);
    const diagnostics = service.getLanguageService(options, fileNames).getSemanticDiagnostics(project.path('src/users.ts'));

    expect(diagnostics.map(({ messageText }) => flattenDiagnosticMessageText(messageText, '\n'))).toEqual([]);
  }, TIMEOUT);
});
