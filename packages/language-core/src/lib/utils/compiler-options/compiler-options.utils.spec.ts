import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { ModuleKind, ModuleResolutionKind } from 'typescript';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startDiskReads } from '../disk-reads/disk-reads.utils';
import { toPosixPath } from '../path/path.utils';
import { loadTsConfig, readProjectConfig } from './compiler-options.utils';

let root: string;
let counter = 0;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'xaendar-compiler-options-'));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const freshDir = (): string => {
  const dir = join(root, `case-${counter++}`);
  mkdirSync(dir, { recursive: true });
  return dir;
};

describe('loadTsConfig()', () => {
  it('returns empty options and no files when no tsconfig.json is found', () => {
    const dir = freshDir();

    expect(loadTsConfig(dir)).toEqual({ options: {}, fileNames: [], configPath: undefined });
  });

  it('loads the compilerOptions from the nearest tsconfig.json', () => {
    const dir = freshDir();
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true } }));

    expect(loadTsConfig(dir).options).toMatchObject({ strict: true });
  });

  it.each([
    { module: 'nodenext' },
    { module: 'node16' },
    { module: 'node20', moduleResolution: 'nodenext' },
    { module: 'esnext', moduleResolution: 'node16' }
  ])('resolves the modules as a bundler does in a project resolving them as Node does, %o', compilerOptions => {
    const dir = freshDir();
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { ...compilerOptions, strict: true } }));

    expect(loadTsConfig(dir).options).toMatchObject({ module: ModuleKind.ESNext, moduleResolution: ModuleResolutionKind.Bundler, strict: true });
  });

  it('keeps how the other projects resolve the modules', () => {
    const dir = freshDir();
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { module: 'preserve' } }));
    expect(loadTsConfig(dir).options.module).toBe(ModuleKind.Preserve);
    expect(loadTsConfig(dir).options.moduleResolution).toBeUndefined();
  });

  it('walks up parent directories to find the tsconfig.json', () => {
    const dir = freshDir();
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true } }));
    const nested = join(dir, 'nested', 'deeper');
    mkdirSync(nested, { recursive: true });

    expect(loadTsConfig(nested).options).toMatchObject({ strict: true });
  });

  it('returns the project files matched by the tsconfig.json include', () => {
    const dir = freshDir();
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ include: ['src/**/*.ts', 'globals.d.ts'] }));
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'src', 'component.ts'), 'export {};');
    writeFileSync(join(dir, 'globals.d.ts'), 'declare global {}');
    writeFileSync(join(dir, 'excluded.ts'), 'export {};');

    const fileNames = loadTsConfig(dir).fileNames.map(fileName => basename(fileName));

    expect(fileNames.sort()).toEqual(['component.ts', 'globals.d.ts']);
  });
});

describe('loadTsConfig() with references', () => {
  /**
   * Writes the files of a project, the ones of JSON given as objects.
   *
   * @param files - The files, by their path in the project.
   * @returns The directory of the project.
   */
  const writeProject = (files: Readonly<Record<string, string | object>>): string => {
    const dir = freshDir();
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), typeof content === 'string' ? content : JSON.stringify(content));
    }

    return dir;
  };

  /**
   * Loads the configuration of a directory of a project.
   *
   * @param dir - The directory of the project.
   * @param from - The directory to load the configuration of, in the project.
   * @returns The configuration read, its files by name and its target.
   */
  const load = (dir: string, from = '') => {
    const { configPath, fileNames, options } = loadTsConfig(join(dir, from));
    return { config: relative(dir, configPath!).replace(/\\/g, '/'), files: fileNames.map(fileName => basename(fileName)).sort(), strict: options.strict };
  };

  it('tells the path of the tsconfig.json, found in a parent directory too', () => {
    const dir = writeProject({ 'tsconfig.json': {}, 'src/app/a.ts': '' });

    expect(load(dir, 'src/app')).toEqual({ config: 'tsconfig.json', files: ['a.ts'], strict: undefined });
  });

  it('reads the project including the components, when the tsconfig.json lists no file', () => {
    const dir = writeProject({
      'tsconfig.json': { files: [], references: [{ path: './tsconfig.node.json' }, { path: './tsconfig.app.json' }] },
      'tsconfig.node.json': { include: ['vite.config.ts'] },
      'tsconfig.app.json': { compilerOptions: { strict: true }, include: ['src'] },
      'vite.config.ts': '',
      'src/card/card.xd.component.ts': '',
      'src/main.ts': ''
    });
    const app = { config: 'tsconfig.app.json', files: ['card.xd.component.ts', 'main.ts'], strict: true };

    expect(load(dir)).toEqual(app);
    expect(load(dir, 'src/card')).toEqual(app);
  });

  it('prefers the project including the components of the directory', () => {
    const dir = writeProject({
      'tsconfig.json': { files: [], references: [{ path: './shop/tsconfig.shop.json' }, { path: './admin' }] },
      'shop/tsconfig.shop.json': {},
      'admin/tsconfig.json': { files: [], references: [{ path: './tsconfig.app.json' }, { path: '..' }, { path: './missing' }] },
      'admin/tsconfig.app.json': { compilerOptions: { strict: true }, include: ['src'] },
      'shop/cart.xd.component.ts': '',
      'admin/src/users.xd.component.ts': ''
    });

    // The templates of a component can be in a folder with no tsconfig.json of its own
    expect(load(dir)).toEqual({ config: 'shop/tsconfig.shop.json', files: ['cart.xd.component.ts'], strict: undefined });
    expect(load(dir, 'shop')).toEqual({ config: 'shop/tsconfig.shop.json', files: ['cart.xd.component.ts'], strict: undefined });
    expect(load(dir, 'admin/src')).toEqual({ config: 'admin/tsconfig.app.json', files: ['users.xd.component.ts'], strict: true });
    expect(load(dir, 'templates')).toEqual({ config: 'shop/tsconfig.shop.json', files: ['cart.xd.component.ts'], strict: undefined });
  });

  it('reads the first project with files when none includes a component', () => {
    const dir = writeProject({
      'tsconfig.json': { files: [], references: [{ path: './tsconfig.empty.json' }, { path: './tsconfig.app.json' }, { path: './tsconfig.node.json' }] },
      'tsconfig.empty.json': { files: [] },
      'tsconfig.app.json': { include: ['src'] },
      'tsconfig.node.json': { include: ['vite.config.ts'] },
      'src/main.ts': '',
      'vite.config.ts': ''
    });

    expect(load(dir)).toEqual({ config: 'tsconfig.app.json', files: ['main.ts'], strict: undefined });
  });

  it('keeps the tsconfig.json listing files of its own, or whose references lead to no file', () => {
    const own = writeProject({ 'tsconfig.json': { include: ['src'], references: [{ path: './tsconfig.app.json' }] }, 'tsconfig.app.json': { include: ['src'] }, 'src/card.xd.component.ts': '' });
    const empty = writeProject({ 'tsconfig.json': { compilerOptions: { strict: true }, files: [], references: [{ path: './missing.json' }] } });

    expect(load(own)).toEqual({ config: 'tsconfig.json', files: ['card.xd.component.ts'], strict: undefined });
    expect(load(empty)).toEqual({ config: 'tsconfig.json', files: [], strict: true });
  });

  it('tells the projects referred to that do not exist, each once, even when another one is read', () => {
    const dir = toPosixPath(writeProject({
      'tsconfig.json': { files: [], references: [{ path: './tsconfig.app.json' }, { path: './tsconfig.spec.json' }, { path: './tsconfig.app.json' }] },
      'tsconfig.spec.json': { include: ['src'] },
      'src/card.spec.ts': ''
    }));

    const { error, fileNames } = loadTsConfig(dir);
    expect(fileNames).toHaveLength(1);
    expect(toPosixPath(error!)).toBe(`The TypeScript configuration of the project cannot be read:\n${dir}/tsconfig.json - TS6053: File '${dir}/tsconfig.app.json' not found.`);
  });

  it.each<[string, Record<string, string | object>, RegExp]>([
    ['a syntax error, with its line', { 'tsconfig.json': '{\n  "files": []\n  "include": ["src"]\n}' }, /read:\n\S+tsconfig\.json:3 - TS1005: ',' expected\.$/],
    ['a syntax error of a project referred to', { 'tsconfig.json': { files: [], references: [{ path: './tsconfig.app.json' }] }, 'tsconfig.app.json': '{ "include" ["src"] }' }, /tsconfig\.app\.json:1 - TS1005: ':' expected\./],
    ['a file it extends that does not exist', { 'tsconfig.json': { extends: './base.json' }, 'a.ts': '' }, /tsconfig\.json - TS(?:5083|6053): .*base\.json/],
    ['a value of the wrong type', { 'tsconfig.json': { compilerOptions: { strict: 'yes' } }, 'a.ts': '' }, /tsconfig\.json - TS5024: .*'strict'/]
  ])('tells %s', (_name, files, message) => {
    expect(loadTsConfig(writeProject(files)).error).toMatch(message);
  });

  it.each<[string, object]>([
    ['listing no file, meant to hold only options', { files: [] }],
    ['whose include matches no file', { include: ['src'] }],
    ['with an option and a value of another version of TypeScript', { compilerOptions: { fromTheFuture: true, stric: true, target: 'es2099' }, watchOptions: { fromTheFuture: true, watchFil: true }, files: ['a.ts'] }]
  ])('tells no error of a configuration %s', (_name, config) => {
    expect(loadTsConfig(writeProject({ 'tsconfig.json': config, 'a.ts': '' })).error).toBeUndefined();
  });
});

describe('readProjectConfig()', () => {
  it('reads the project of a directory once for a request, and again for the next one', () => {
    const dir = freshDir();
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true } }));
    const config = readProjectConfig(dir);
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: false } }));

    expect(config).toMatchObject({ options: { strict: true }, fileNames: [] });
    expect(readProjectConfig(dir)).toBe(config);

    startDiskReads();
    expect(readProjectConfig(dir).options.strict).toBe(false);
  });

  it('gives each directory the project of its components, among the ones of the same tsconfig.json', () => {
    const dir = freshDir();
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ files: [], references: [{ path: './tsconfig.shop.json' }, { path: './tsconfig.admin.json' }] }));
    for (const name of ['shop', 'admin']) {
      mkdirSync(join(dir, name));
      writeFileSync(join(dir, `tsconfig.${name}.json`), JSON.stringify({ include: [name] }));
      writeFileSync(join(dir, name, `${name}.xd.component.ts`), '');
    }

    const projects = ['shop', 'admin'].map(name => basename(readProjectConfig(join(dir, name)).configPath!));
    expect(projects).toEqual(['tsconfig.shop.json', 'tsconfig.admin.json']);
  });
});
