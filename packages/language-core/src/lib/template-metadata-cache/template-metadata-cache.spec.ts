import type { ComponentOrDirectiveMetadata } from '@xaendar/compiler';
import { utimesSync } from 'node:fs';
import { sys } from 'typescript';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { removeDocumentOverlay, setDocumentOverlay } from '../language-service/language-service';
import { createFixtureProject } from '../testing/fixture-project/fixture-project.utils';
import type { FixtureProject } from '../types/fixture-project.type';
import { loadTsConfig } from '../utils/compiler-options/compiler-options.utils';
import { TemplateMetadataCache } from './template-metadata-cache';

let project: FixtureProject;

beforeAll(() => {
  project = createFixtureProject();
});

afterAll(() => {
  project.dispose();
});

/**
 * A module declaring a component whose two inputs a template binds by the same name, which no metadata describes.
 */
const CLASH = [
  'import { InputSignal, Property, WebComponent } from \'@xaendar/core\';',
  '@WebComponent({ selector: \'clash-el\', templateUrl: \'./clash.html\' })',
  'export class Clash {',
  '  @Property(\'\') accessor first!: InputSignal<string>;',
  '  @Property(\'\', { alias: \'first\' }) accessor second!: InputSignal<string>;',
  '}',
  'export function helper(): void {}',
  ''
].join('\n');

describe('TemplateMetadataCache', () => {
  it('extracts the metadata of the components and directives of an imported file, once while its text is unchanged', async () => {
    const cache = new TemplateMetadataCache();
    const child = await cache.getOrInsert('Child', [project.path('src'), './child']);

    expect(child).toMatchObject({ type: 'component', selector: 'my-child' });
    expect(await cache.getOrInsert('Child', [project.path('src'), './child'])).toBe(child);
    expect(await cache.getOrInsert('Media', [project.path('src'), './directives'])).toMatchObject({ type: 'directive', selector: 'media' });
    // A path to the file itself
    expect(await cache.getOrInsert('Child', project.path('src/child.ts'))).toBe(child);
  });

  it('extracts the metadata again when the file is invalidated, or its unsaved text changes', async () => {
    const cache = new TemplateMetadataCache();
    const first = await cache.getOrInsert('Tooltip', [project.path('src'), './directives']);

    cache.invalidate(project.path('src/directives.ts'));
    const second = await cache.getOrInsert('Tooltip', [project.path('src'), './directives']);
    expect(second).not.toBe(first);

    setDocumentOverlay(project.path('src/directives.ts'), '@Directive({ selector: \'renamed\' })\nexport class Tooltip {}\n');
    expect(await cache.getOrInsert('Tooltip', [project.path('src'), './directives'])).toMatchObject({ selector: 'renamed' });
    removeDocumentOverlay(project.path('src/directives.ts'));
  });

  it('extracts the metadata again when a base class changed, with no one telling it', async () => {
    const cache = new TemplateMetadataCache();
    const base = (input: string) => `export class HeirBase {\n  @Property(\'\') accessor ${input}!: InputSignal<string>;\n}\n`;
    const heir = () => cache.getOrInsert('Heir', project.path('src/heir.ts'));
    project.write('src/heir-base.ts', base('label'));
    project.write('src/heir.ts', 'import { HeirBase } from \'./heir-base\';\n@Directive({ selector: \'heir\' })\nexport class Heir extends HeirBase {}\n');
    const first = await heir();
    expect([...first.properties.keys()]).toEqual(['label']);
    expect(await heir()).toBe(first);

    project.write('src/heir-base.ts', base('caption'));
    utimesSync(project.path('src/heir-base.ts'), 1, 1);
    expect([...(await heir()).properties.keys()]).toEqual(['caption']);
  });

  it('extracts the metadata again once the file of a missing base class is created', async () => {
    const cache = new TemplateMetadataCache();
    const heir = () => cache.getOrInsert('LateHeir', project.path('src/late-heir.ts'));
    project.write('src/late-heir.ts', 'import { LateBase } from \'./late-base\';\n@Directive({ selector: \'late-heir\' })\nexport class LateHeir extends LateBase {}\n');
    expect([...(await heir()).properties.keys()]).toEqual([]);

    project.write('src/late-base.ts', 'export class LateBase {\n  @Property(\'\') accessor label!: InputSignal<string>;\n}\n');
    expect([...(await heir()).properties.keys()]).toEqual(['label']);
  });

  it('returns the metadata of every component and directive of a module, none if it cannot be resolved or read', async () => {
    const cache = new TemplateMetadataCache();
    const metadatas = await cache.getModuleMetadatas(project.path('src'), './directives');

    expect([...metadatas!.keys()]).toEqual(['Tooltip', 'Media']);
    expect(metadatas!.get('Tooltip')).toBe(await cache.getOrInsert('Tooltip', [project.path('src'), './directives']));
    expect(await cache.getModuleMetadatas(project.path('src'), './missing')).toBeUndefined();
    expect(await cache.getModuleMetadatas(project.path('src'), 'a-package')).toBeUndefined();
  });

  it('returns no metadata for a module whose metadata cannot be extracted', async () => {
    const cache = new TemplateMetadataCache();
    project.write('src/clash.ts', CLASH);

    expect(await cache.getModuleMetadatas(project.path('src'), './clash')).toBeUndefined();
  });

  it('returns the metadata stored by selector, until cleared', async () => {
    const cache = new TemplateMetadataCache();
    const metadata = { selector: 'stored' } as ComponentOrDirectiveMetadata;
    cache.set('stored', metadata);

    expect(await cache.getOrInsert('stored')).toBe(metadata);

    cache.clear();
    await expect(cache.getOrInsert('stored')).rejects.toThrow('Class "stored" was not found in the import from undefined');
  });

  it('throws for a class the module doesn\'t declare, or a module that cannot be resolved or read', async () => {
    const cache = new TemplateMetadataCache();
    project.write('src/empty.ts', 'export {};\nexport class Plain {}\n');

    await expect(cache.getOrInsert('Plain', [project.path('src'), './empty'])).rejects.toThrow('Class "Plain" was not found in the import from ./empty');
    await expect(cache.getOrInsert('Child', [project.path('src'), './missing'])).rejects.toThrow('Class "Child" was not found in the import from ./missing');
    await expect(cache.getOrInsert('Child', project.path('src/missing.ts'))).rejects.toThrow(`Class "Child" was not found in the import from ${project.path('src/missing.ts')}`);
  });

  it('resolves an import to the component or directive it names, and any other export or a namespace to a symbol of its module, reactive for a namespace', async () => {
    const cache = new TemplateMetadataCache();
    const src = project.path('src');

    expect(await cache.getImport('Child', 'Child', src, './child')).toMatchObject({ type: 'component', className: 'Child' });
    expect(await cache.getImport('formatDate', 'format', src, './utils')).toEqual({ type: 'symbol', modulePath: project.path('src/utils.ts'), reactive: false });
    expect(await cache.getImport('*', 'child', src, './child')).toEqual({ type: 'symbol', modulePath: project.path('src/child.ts'), reactive: true });
    await expect(cache.getImport('Child', 'Child', src, './missing')).rejects.toThrow('Cannot find module "./missing"');
  });

  it('gives the symbol of a scope what the scope declares', async () => {
    project.write('src/scoped.ts', 'import { createScope } from \'@xaendar/core\';\nimport { Child } from \'./child\';\nexport const legacy = createScope(\'legacy\', { elements: { \'old-child\': Child } });\n');

    expect(await new TemplateMetadataCache().getImport('legacy', 'legacy', project.path('src'), './scoped')).toMatchObject({ type: 'symbol', scope: { name: 'legacy', elements: [{ key: 'old-child', imported: 'Child', path: './child' }] } });
  });

  it('resolves a component or a directive a barrel re-exports to the metadata of the file declaring it', async () => {
    const cache = new TemplateMetadataCache();
    const src = project.path('src');
    project.write('src/barrel.ts', 'export * from \'./child\';\nexport { Tooltip as Hint } from \'./directives\';\nexport { formatDate } from \'./utils\';\n');

    const child = await cache.getImport('Child', 'Child', src, './barrel');
    expect(child).toMatchObject({ type: 'component', className: 'Child' });
    expect((child as ComponentOrDirectiveMetadata).modulePath).toMatch(/\/src\/child\.ts$/);
    expect(await cache.getImport('Hint', 'Hint', src, './barrel')).toMatchObject({ type: 'directive', className: 'Tooltip' });
    expect(await cache.getImport('formatDate', 'formatDate', src, './barrel')).toEqual({ type: 'symbol', modulePath: project.path('src/barrel.ts'), reactive: false });
    expect(await cache.getOrInsert('Child', [src, './barrel'])).toBe(child);
    await expect(cache.getOrInsert('formatDate', [src, './barrel'])).rejects.toThrow('Class "formatDate" was not found in the import from ./barrel');
  });

  it('resolves the imports of a package and of an alias of the project, with the options of the project', async () => {
    const cache = new TemplateMetadataCache(loadTsConfig(project.root).options);
    const src = project.path('src');

    expect(await cache.getImport('formatPrice', 'formatPrice', src, '@acme/format')).toEqual({
      type: 'symbol',
      modulePath: project.path('node_modules/@acme/format/index.d.ts'),
      importPath: '@acme/format',
      reactive: false
    });
    expect(await cache.getImport('Child', 'Child', src, '@app/child')).toMatchObject({ type: 'component', className: 'Child' });
    expect(await cache.getImport('LIMIT', 'LIMIT', src, '@app/utils')).toEqual({ type: 'symbol', modulePath: project.path('src/utils.ts'), reactive: false });
    expect(await cache.getModuleMetadatas(src, '@app/directives')).toBeDefined();
    expect(await cache.getOrInsert('Media', [src, '@app/directives'])).toMatchObject({ selector: 'media' });
    await expect(cache.getImport('x', 'x', src, '@acme/missing')).rejects.toThrow('Cannot find module "@acme/missing"');
  });

  it('reads a component of a compiled library from the manifest of its package', async () => {
    project.write('node_modules/@acme/kit/package.json', JSON.stringify({ name: '@acme/kit', exports: { '.': { types: './public-api.d.ts' } }, xaendar: { manifest: './xaendar-manifest.json' } }));
    project.write('node_modules/@acme/kit/public-api.d.ts', 'export declare class Badge {}\nexport declare const VERSION: string;\n');
    project.write('node_modules/@acme/kit/xaendar-manifest.json', JSON.stringify({
      schemaVersion: 2, name: '@acme/kit', version: '1.0.0', xaendar: '1.0.0', ssr: false, selectors: ['kit-badge'],
      exports: { '.': { Badge: 'public-api#Badge' } },
      declarations: { 'public-api#Badge': { type: 'component', className: 'Badge', selector: 'kit-badge', module: '.', types: './public-api.d.ts', inputs: [], events: [] } }
    }));
    const cache = new TemplateMetadataCache(loadTsConfig(project.root).options);
    const src = project.path('src');

    const badge = await cache.getImport('Badge', 'Badge', src, '@acme/kit');
    expect(badge).toMatchObject({ type: 'component', selector: 'kit-badge', importPath: '@acme/kit', library: { name: '@acme/kit' } });
    expect(await cache.getOrInsert('Badge', [src, '@acme/kit'])).toBe(badge);
    expect(await cache.getImport('VERSION', 'VERSION', src, '@acme/kit')).toMatchObject({ type: 'symbol', importPath: '@acme/kit' });
    expect(await cache.getImport('*', 'kit', src, '@acme/kit')).toMatchObject({ type: 'symbol', importPath: '@acme/kit' });
  });

  it('finds no metadata in a file whose decorators don\'t declare literal selectors', async () => {
    const cache = new TemplateMetadataCache();
    project.write('src/dynamic.ts', 'const name = \'x\';\n@WebComponent({ selector: name, templateUrl: name })\nexport class Dynamic {}\n@Directive({ selector: name })\nexport class DynamicDirective {}\n');

    await expect(cache.getOrInsert('Dynamic', [project.path('src'), './dynamic'])).rejects.toThrow('Class "Dynamic" was not found in the import from ./dynamic');
  });

  it('returns the declarations of the given files, skipping the ones that cannot declare any', async () => {
    const cache = new TemplateMetadataCache();
    project.write('src/clash.ts', CLASH);
    const files = ['child.ts', 'directives.ts', 'child-base.ts', 'dynamic.ts', 'clash.ts', 'missing.ts', 'types.d.ts', 'child.spec.ts'].map(name => project.path(`src/${name}`));

    const declarations = await cache.getDeclarations(files);

    expect([...declarations!.keys()]).toEqual([project.path('src/child.ts'), project.path('src/directives.ts')]);
    expect([...declarations!.get(project.path('src/directives.ts'))!.keys()]).toEqual(['Tooltip', 'Media']);
    expect(await cache.getDeclarations([project.path('src/child-base.ts'), project.path('src/missing.ts')])).toBeUndefined();
  });

  it('keeps of the declarations only what tells and proposes them, no node of their files', async () => {
    const cache = new TemplateMetadataCache();
    const files = [project.path('src/child.ts'), project.path('src/directives.ts')];

    const declarations = await cache.getDeclarations(files);

    expect(declarations!.get(files[0])!.get('Child')).toEqual({ type: 'component', className: 'Child', selector: 'my-child', modulePath: files[0], extends: undefined, templateUrl: './child.html' });
    expect(declarations!.get(files[1])!.get('Media')).toEqual({ type: 'directive', className: 'Media', selector: 'media', modulePath: files[1] });
    // The metadata of the same file are the ones an import needs, whichever is asked first
    const child = await cache.getOrInsert('Child', files[0]);
    expect(child).toHaveProperty('typescriptNodes');
    cache.invalidate(files[0]);
    await cache.getOrInsert('Child', files[0]);
    expect((await cache.getDeclarations(files))!.get(files[0])).toEqual(declarations!.get(files[0]));
  });

  it('reads the declarations of a file again when one of its base classes changes', async () => {
    const cache = new TemplateMetadataCache();
    const fileName = project.path('src/leaf.ts');
    const base = project.path('src/leaf-base.ts');
    project.write('src/leaf-base.ts', 'export class LeafBase {}\n');
    project.write('src/leaf.ts', 'import { LeafBase } from \'./leaf-base\';\n@Directive({ selector: \'leaf\' })\nexport class Leaf extends LeafBase {\n  @Property(\'\', { alias: \'size\' }) accessor a!: InputSignal<string>;\n}\n');
    const first = (await cache.getDeclarations([fileName]))!.get(fileName);
    expect((await cache.getDeclarations([fileName]))!.get(fileName)).toBe(first);

    // The input inherited has the name of the one of the class: nothing describes the directive any more
    project.write('src/leaf-base.ts', 'export class LeafBase {\n  @Property(\'\') accessor size!: InputSignal<string>;\n}\n');
    cache.invalidate(base);
    expect(await cache.getDeclarations([fileName])).toBeUndefined();

    project.write('src/leaf.ts', '@Directive({ selector: \'twig\' })\nexport class Leaf {}\n');
    expect((await cache.getDeclarations([fileName]))!.get(fileName)!.get('Leaf')).toMatchObject({ selector: 'twig' });
  });

  it('reads the text of a file declaring some once while it does not change, on disk or in the editor', async () => {
    const cache = new TemplateMetadataCache();
    const fileName = project.path('src/kept.ts');
    const directive = (selector: string) => `@Directive({ selector: '${selector}' })\nexport class Kept {}\n`;
    const selectorOf = async () => (await cache.getDeclarations([fileName]))?.get(fileName)?.get('Kept')?.selector;
    project.write('src/kept.ts', directive('first'));
    const readFile = vi.spyOn(sys, 'readFile');
    try {
      expect([await selectorOf(), await selectorOf()]).toEqual(['first', 'first']);
      expect(readFile).toHaveBeenCalledOnce();

      project.write('src/kept.ts', directive('second'));
      utimesSync(fileName, 1, 1);
      expect(await selectorOf()).toBe('second');

      setDocumentOverlay(fileName, directive('unsaved'));
      expect([await selectorOf(), await selectorOf()]).toEqual(['unsaved', 'unsaved']);
      expect(readFile).toHaveBeenCalledTimes(2);

      removeDocumentOverlay(fileName);
      expect(await selectorOf()).toBe('second');

      project.write('src/kept.ts', 'export class Kept {}\n');
      utimesSync(fileName, 2, 2);
      expect(await selectorOf()).toBeUndefined();
    } finally {
      removeDocumentOverlay(fileName);
      readFile.mockRestore();
    }
  });

  it('reads again a file that was found to declare nothing once it is invalidated or the cache cleared', async () => {
    const cache = new TemplateMetadataCache();
    const fileName = project.path('src/late.ts');
    project.write('src/late.ts', 'export class Late {}\n');
    expect(await cache.getDeclarations([fileName])).toBeUndefined();

    project.write('src/late.ts', '@Directive({ selector: \'late\' })\nexport class Late {}\n');
    expect(await cache.getDeclarations([fileName])).toBeUndefined();

    cache.invalidate(fileName);
    expect([...(await cache.getDeclarations([fileName]))!.get(fileName)!.keys()]).toEqual(['Late']);

    project.write('src/late.ts', 'export class Late {}\n');
    cache.clear();
    expect(await cache.getDeclarations([fileName])).toBeUndefined();
  });
});
