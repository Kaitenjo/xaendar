import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createSourceFile, isClassDeclaration, ScriptTarget, VariableStatement } from 'typescript';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ResolvedClass } from '../../types/resolved-class.type';
import { clearSourceFileCache, findInheritanceFiles, findUnresolvedBase, resolveBaseClassOf, resolveClassReference, resolveExportedClass } from './resolve-declaration.utils';

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return {
    ...actual,
    readFileSync: vi.fn(actual.readFileSync)
  };
});

/**
 * Temporary directory holding the fixture files, created once for the whole suite.
 */
let root: string;

/**
 * Incrementing id used to give each case its own fixture sub-directory.
 */
let counter = 0;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'xaendar-resolve-'));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

beforeEach(() => {
  clearSourceFileCache();
  vi.mocked(readFileSync).mockClear();
});

/**
 * Writes `content` to `file`, creating its parent directory if missing.
 *
 * @param file - Absolute path of the file to write.
 * @param content - The file content.
 */
const write = (file: string, content: string): void => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
};

/**
 * Converts a path to posix form, replacing backslashes with slashes.
 *
 * @param path - The path to convert.
 * @returns The path in posix format.
 */
const posix = (path: string): string => path.replace(/\\/g, '/');

/**
 * Parses `source`, placed in a fresh directory, and finds its `Cmp` class.
 *
 * @param source - The TypeScript source declaring a `Cmp` class.
 * @param prepare - Callback adding sibling fixture files to the fresh directory.
 * @returns The class, with its file.
 */
const parse = (source: string, prepare: (dir: string) => void): ResolvedClass => {
  const dir = posix(join(root, `case-${counter++}`));
  mkdirSync(dir, { recursive: true });
  prepare(dir);
  const sourceFile = createSourceFile(`${dir}/main.ts`, source, ScriptTarget.Latest, true);
  return { sourceFile, declaration: sourceFile.statements.filter(isClassDeclaration).find(statement => statement.name?.text === 'Cmp')! };
};

/**
 * Parses `source`, placed in a fresh directory, and resolves the base class of its `Cmp` class.
 *
 * @param source - The TypeScript source declaring a `Cmp` class.
 * @param prepare - Callback adding sibling fixture files to the fresh directory.
 * @returns The name of the resolved base class and the file declaring it, relative to the directory.
 */
const resolve = (source: string, prepare: (dir: string) => void = () => undefined): { name: string | undefined, file: string } | undefined => {
  const klass = parse(source, prepare);
  const base = resolveBaseClassOf(klass);
  return base && { name: base.declaration.name?.text, file: posix(base.sourceFile.fileName).replace(`${dirname(klass.sourceFile.fileName)}/`, '') };
};

describe('resolveBaseClassOf', () => {
  it('resolves the base class declared in the file or imported into it', () => {
    expect(resolve('class Base {}\nclass Cmp extends Base {}')).toEqual({ name: 'Base', file: 'main.ts' });
    expect(resolve('import { Base } from \'./base\';\nclass Cmp extends Base {}', dir => write(`${dir}/base.ts`, 'export class Base {}'))).toEqual({ name: 'Base', file: 'base.ts' });
  });

  it('resolves the base class through namespace imports and re-exports', () => {
    expect(resolve('import * as ns from \'./barrel\';\nclass Cmp extends ns.Base {}', dir => {
      write(`${dir}/barrel.ts`, 'export * from \'./base\';');
      write(`${dir}/base.ts`, 'export class Base {}');
    })).toEqual({ name: 'Base', file: 'base.ts' });
  });

  it('resolves nothing when the class extends nothing or an unknown class', () => {
    expect(resolve('class Cmp {}')).toBeUndefined();
    expect(resolve('class Cmp extends Missing {}')).toBeUndefined();
  });

  it('follows the function a file exports by default, whose names are the ones of its file', () => {
    for (const exported of ['export default base => class Counting extends base {};', 'const Counting = base => class Counting extends base {};\nexport default Counting;', 'export default function (base) { return class Counting extends base {}; }']) {
      expect(resolve('import Counted from \'./counting\';\nclass Cmp extends Counted(Base) {}', dir => write(`${dir}/counting.ts`, exported))).toEqual({ name: 'Counting', file: 'counting.ts' });
    }
  });
});

describe('findUnresolvedBase', () => {
  /**
   * Resolves the package of the framework to a file of the directory, as the repository does to its sources.
   */
  const find = (source: string, prepare: (dir: string) => void) => {
    const klass = parse(source, prepare);
    const base = findUnresolvedBase(klass, { paths: { '@xaendar/core': [`${dirname(klass.sourceFile.fileName)}/core.ts`] } });
    return base && { text: base.expression.getText(base.sourceFile), unreadable: base.unreadable };
  };

  it('does not follow customElementOf into its source', () => {
    expect(find('import { customElementOf } from \'@xaendar/core\';\nclass Cmp extends customElementOf(HTMLButtonElement) {}', dir => {
      write(`${dir}/core.ts`, 'export function customElementOf(base) { let klass = CLASSES.get(base); return klass; }');
    })).toEqual({ text: 'customElementOf(HTMLButtonElement)', unreadable: false });
  });

  it('cannot read a variable of a declaration file, but the one TypeScript writes for the base class of a class', () => {
    const declarations = (dir: string) => write(`${dir}/library.d.ts`, 'export declare const Counted: unknown;\ndeclare const Card_base: unknown;\nexport declare class Card extends Card_base {}');

    expect(find('import { Counted } from \'./library\';\nclass Cmp extends Counted {}', declarations)).toEqual({ text: 'Counted', unreadable: true });
    const card = resolveBaseClassOf(parse('import { Card } from \'./library\';\nclass Cmp extends Card {}', declarations))!;
    expect(findUnresolvedBase(card)).toMatchObject({ unreadable: false });
  });
});

describe('findInheritanceFiles', () => {
  /**
   * Parses `source`, placed in a fresh directory, and finds the inheritance files of its `Cmp` class.
   */
  const inheritanceOf = (source: string, prepare: (dir: string) => void = () => undefined): string[] => {
    const dir = posix(join(root, `case-${counter++}`));
    mkdirSync(dir, { recursive: true });
    prepare(dir);
    const sourceFile = createSourceFile(`${dir}/main.ts`, source, ScriptTarget.Latest, true);
    const declaration = sourceFile.statements.filter(isClassDeclaration).find(statement => statement.name?.text === 'Cmp')!;
    return findInheritanceFiles({ sourceFile, declaration }).map(file => posix(file).replace(`${dir}/`, '')).sort();
  };

  it('finds the files declaring the base classes, at any depth, and the modules re-exporting them, not the one of the class', () => {
    expect(inheritanceOf('import { Middle } from \'./barrel\';\nclass Cmp extends Middle {}', dir => {
      write(`${dir}/barrel.ts`, 'export * from \'./middle\';');
      write(`${dir}/middle.ts`, 'import { Base } from \'./base\';\nexport class Middle extends Base {}');
      write(`${dir}/base.ts`, 'export class Base {}');
    })).toEqual(['barrel.ts', 'base.ts', 'middle.ts']);
  });

  it('finds the files of the project a missing module would be, imported by the class or by one of its bases, not the ones of a package', () => {
    expect(inheritanceOf('import { Base } from \'./base\';\nclass Cmp extends Base {}')).toEqual(['base.d.ts', 'base.ts', 'base/index.d.ts', 'base/index.ts']);
    expect(inheritanceOf('import { Middle } from \'./middle\';\nclass Cmp extends Middle {}', dir => {
      write(`${dir}/middle.ts`, 'import { Base } from \'./base.js\';\nexport class Middle extends Base {}');
    })).toEqual(expect.arrayContaining(['base.ts', 'middle.ts']));
    expect(inheritanceOf('import { Base } from \'missing-package\';\nclass Cmp extends Base {}')).toEqual([]);
  });

  it('finds nothing for a class extending nothing, or a class of its own file, and stops on a circular inheritance', () => {
    expect(inheritanceOf('class Cmp {}')).toEqual([]);
    expect(inheritanceOf('class Base {}\nclass Cmp extends Base {}')).toEqual([]);
    const circular = 'import { Base } from \'./base\';\nexport class Cmp extends Base {}';
    expect(inheritanceOf(circular, dir => {
      write(`${dir}/main.ts`, circular);
      write(`${dir}/base.ts`, 'import { Cmp } from \'./main\';\nexport class Base extends Cmp {}');
    })).toEqual(['base.ts']);
  });
});

describe('resolveClassReference', () => {
  /**
   * Parses `source`, placed in a fresh directory, and resolves the class its last statement, an expression, refers to.
   */
  const resolveExpression = (source: string, expression: string, prepare: (dir: string) => void = () => undefined) => {
    const dir = posix(join(root, `case-${counter++}`));
    mkdirSync(dir, { recursive: true });
    prepare(dir);
    const sourceFile = createSourceFile(`${dir}/main.ts`, `${source}\nconst target = ${expression};`, ScriptTarget.Latest, true);
    const statement = sourceFile.statements.at(-1) as VariableStatement;
    const resolved = resolveClassReference(sourceFile, statement.declarationList.declarations[0].initializer!);

    return resolved && { name: resolved.declaration.name?.text, file: posix(resolved.sourceFile.fileName).replace(`${dir}/`, '') };
  };

  it('resolves a class declared in the file or imported into it', () => {
    expect(resolveExpression('class Tooltip {}', 'Tooltip')).toEqual({ name: 'Tooltip', file: 'main.ts' });
    expect(resolveExpression('import { Tooltip } from \'./tooltip\';', 'Tooltip', dir => write(`${dir}/tooltip.ts`, 'export class Tooltip {}'))).toEqual({ name: 'Tooltip', file: 'tooltip.ts' });
  });

  it('resolves a class through a namespace import', () => {
    expect(resolveExpression('import * as ns from \'./tooltip\';', 'ns.Tooltip', dir => write(`${dir}/tooltip.ts`, 'export class Tooltip {}'))).toEqual({ name: 'Tooltip', file: 'tooltip.ts' });
  });

  it('resolves nothing for an unknown class or an expression that is not a name', () => {
    expect(resolveExpression('', 'Missing')).toBeUndefined();
    expect(resolveExpression('', 'make()')).toBeUndefined();
  });
});

describe('resolveExportedClass', () => {
  /**
   * Writes the modules of a fresh directory, and resolves the class its `main.ts` exports under a name.
   */
  const resolveExported = (files: Record<string, string>, exportedName: string) => {
    const dir = posix(join(root, `case-${counter++}`));
    for (const [name, content] of Object.entries(files)) {
      write(`${dir}/${name}`, content);
    }

    const resolved = resolveExportedClass(`${dir}/main.ts`, exportedName);
    return resolved && { name: resolved.declaration.name?.text, file: posix(resolved.sourceFile.fileName).replace(`${dir}/`, '') };
  };

  it('resolves a class the module declares, or exports under another name', () => {
    expect(resolveExported({ 'main.ts': 'export class Card {}' }, 'Card')).toEqual({ name: 'Card', file: 'main.ts' });
    expect(resolveExported({ 'main.ts': 'class Card {}\nexport { Card as Tile };' }, 'Tile')).toEqual({ name: 'Card', file: 'main.ts' });
    expect(resolveExported({ 'main.ts': 'export default class Card {}' }, 'default')).toEqual({ name: 'Card', file: 'main.ts' });
  });

  it('follows the re-exports of a barrel to the file declaring the class', () => {
    const card = { 'card/card.ts': 'export class Card {}' };
    expect(resolveExported({ ...card, 'main.ts': 'export * from \'./card/card\';' }, 'Card')).toEqual({ name: 'Card', file: 'card/card.ts' });
    expect(resolveExported({ ...card, 'main.ts': 'export { Card as Tile } from \'./card/card\';' }, 'Tile')).toEqual({ name: 'Card', file: 'card/card.ts' });
    expect(resolveExported({ ...card, 'main.ts': 'import { Card } from \'./card/card\';\nexport { Card };' }, 'Card')).toEqual({ name: 'Card', file: 'card/card.ts' });
    expect(resolveExported({ ...card, 'index.ts': 'export * from \'./card/card\';', 'main.ts': 'export * from \'./index\';' }, 'Card')).toEqual({ name: 'Card', file: 'card/card.ts' });
  });

  it('resolves nothing for a name the module does not export as a class, or a module that cannot be read', () => {
    expect(resolveExported({ 'main.ts': 'export function format() {}' }, 'format')).toBeUndefined();
    expect(resolveExported({ 'main.ts': 'class Card {}\nexport class Other {}' }, 'Card')).toBeUndefined();
    expect(resolveExported({ 'main.ts': 'export default class Card {}' }, 'Card')).toBeUndefined();
    expect(resolveExported({ 'main.ts': 'class Card {}\nexport { Card as default };' }, 'default')).toEqual({ name: 'Card', file: 'main.ts' });
    expect(resolveExported({ 'main.ts': 'export * from \'./main\';' }, 'Card')).toBeUndefined();
    expect(resolveExportedClass(posix(join(root, 'missing.ts')), 'Card')).toBeUndefined();
  });
});

describe('clearSourceFileCache', () => {
  it('makes an unchanged file be parsed again', () => {
    const dir = posix(join(root, `case-${counter++}`));
    const basePath = `${dir}/base.ts`;
    write(basePath, 'export class Base {}');
    const sourceFile = createSourceFile(`${dir}/main.ts`, 'import { Base } from \'./base\';\nclass Cmp extends Base {}', ScriptTarget.Latest, true);
    const declaration = sourceFile.statements.filter(isClassDeclaration)[0];
    const baseReads = () => vi.mocked(readFileSync).mock.calls.filter(([path]) => path === basePath).length;

    resolveBaseClassOf({ sourceFile, declaration });
    resolveBaseClassOf({ sourceFile, declaration });
    expect(baseReads()).toBe(1);

    clearSourceFileCache();
    resolveBaseClassOf({ sourceFile, declaration });
    expect(baseReads()).toBe(2);
  });
});

describe('cacheDeclarationFiles', () => {
  /**
   * Loads a module of its own, whose files are not cached until asked.
   */
  const freshModule = async () => {
    vi.resetModules();
    return import('./resolve-declaration.utils');
  };

  it('reads a changed file again only once a change of the files is reported', async () => {
    const mod = await freshModule();
    mod.cacheDeclarationFiles();
    const dir = posix(join(root, `case-${counter++}`));
    write(`${dir}/base.ts`, 'export class Base {}');
    const sourceFile = createSourceFile(`${dir}/main.ts`, 'import { Base } from \'./base\';\nclass Cmp extends Base {}', ScriptTarget.Latest, true);
    const declaration = sourceFile.statements.filter(isClassDeclaration)[0];

    expect(mod.resolveBaseClassOf({ sourceFile, declaration })?.declaration.name?.text).toBe('Base');
    write(`${dir}/base.ts`, 'export class Other {}');
    expect(mod.resolveBaseClassOf({ sourceFile, declaration })?.declaration.name?.text).toBe('Base');

    mod.invalidateDeclarationFiles();
    expect(mod.resolveBaseClassOf({ sourceFile, declaration })).toBeUndefined();
  });

  it('resolves a module created meanwhile, as a package installed, once a change of the files is reported', async () => {
    const mod = await freshModule();
    mod.cacheDeclarationFiles();
    const dir = posix(join(root, `case-${counter++}`));
    const resolveLater = () => mod.resolveModulePath('./later', `${dir}/main.ts`, mod.DEFAULT_COMPILER_OPTIONS);

    expect(resolveLater()).toBeUndefined();
    write(`${dir}/later.ts`, 'export const later = 1;');
    expect(resolveLater()).toBeUndefined();

    mod.invalidateDeclarationFiles();
    expect(resolveLater()).toBe(`${dir}/later.ts`);
  });

  it('asks the disk at every resolution while the files are not cached', async () => {
    const mod = await freshModule();
    const dir = posix(join(root, `case-${counter++}`));
    const resolveLater = () => mod.resolveModulePath('./later', `${dir}/main.ts`, mod.DEFAULT_COMPILER_OPTIONS);

    expect(resolveLater()).toBeUndefined();
    write(`${dir}/later.ts`, 'export const later = 1;');
    expect(resolveLater()).toBe(`${dir}/later.ts`);
  });
});
