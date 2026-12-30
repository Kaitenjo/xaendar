import { createRegistry, TemplateError } from '@xaendar/compiler';
import { fakeExtension } from '@xaendar/compiler/testing';
import { readFileSync, rmSync } from 'node:fs';
import { sys } from 'typescript';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { getProjectLanguageService } from '../language-service/language-service';
import { getTemplateHover } from '../template-hover/template-hover';
import { createFixtureProject } from '../testing/fixture-project/fixture-project.utils';
import type { FixtureProject } from '../types/fixture-project.type';
import { normalizeFileName } from '../utils/path/path.utils';
import { analyzeCompletionTemplate, analyzeTemplate, invalidateTemplateMetadata, removeTemplateAnalysis, resolveExportCandidates, resolveImportCandidates, resolveModuleExports, resolveModuleMetadatas, resolveTemplateImports } from './template-analysis';

const TIMEOUT = 60_000;
let project: FixtureProject;

beforeAll(() => {
  project = createFixtureProject();
});

afterAll(() => {
  project.dispose();
});

describe('analyzeTemplate', () => {
  it('parses the template, resolves its imports and registers its type-check shim', async () => {
    const source = '@import { Child } from \'./child\';\n@import { Tooltip, Media as M } from \'./directives\';\n<my-child label="{title}"></my-child>';
    const { analysis, error, ast } = await project.analyze(source);

    expect(error).toBeUndefined();
    expect(ast).toBe(analysis!.ast);
    expect(analysis!.source).toBe(source);
    expect(analysis!.imports.map(({ specifier, metadata }) => [specifier.local, metadata.className])).toEqual([['Child', 'Child'], ['Tooltip', 'Tooltip'], ['M', 'Media']]);
    expect(analysis!.metadatas.map(({ selector }) => selector)).toEqual(['my-child', 'tooltip', 'media']);
    expect(analysis!.typeCheck.text).toContain('(root.title) satisfies');
    expect(analysis!.shimPath).toBe(`${project.path('src/app.ts')}.App.__typecheck__.ts`);
    expect(analysis!.languageService.getProgram()!.getSourceFile(analysis!.shimPath)).toBeDefined();
    expect([...analysis!.dependencies].sort()).toEqual([
      normalizeFileName(project.path('src/app.ts')),
      normalizeFileName(project.path('src/child.ts')),
      // The base class of Child, whose events it inherits
      normalizeFileName(project.path('src/child-base.ts')),
      // The template of Child, whose parts the exportparts of the template read
      normalizeFileName(project.path('src/child.html')),
      normalizeFileName(project.path('src/directives.ts')),
      normalizeFileName(project.path('stubs/core.ts'))
    ].sort());
  }, TIMEOUT);

  it('shares the libraries of TypeScript between the projects compiled with the same options, each with its own paths', async () => {
    const other = createFixtureProject();
    const source = '<p>{title}</p>';
    const { analysis } = await project.analyze(source);
    const { analysis: otherAnalysis } = await other.analyze(source);
    const program = analysis!.languageService.getProgram()!;
    const otherProgram = otherAnalysis!.languageService.getProgram()!;
    const library = program.getSourceFiles().find(({ fileName }) => fileName.endsWith('/lib.dom.d.ts'))!;

    expect(program.getCompilerOptions().pathsBasePath).not.toBe(otherProgram.getCompilerOptions().pathsBasePath);
    expect(otherProgram.getSourceFile(library.fileName)).toBe(library);
    expect(otherProgram.getSourceFile(other.path('stubs/core.ts'))).toBeDefined();

    // A project closed leaves the files the others use
    getProjectLanguageService(other.path('tsconfig.json')).dispose();
    other.dispose();
    expect(analysis!.languageService.getSemanticDiagnostics(analysis!.shimPath)).toEqual([]);
    const { analysis: next } = await project.analyze('<b>{title}</b>');
    expect(next!.languageService.getProgram()!.getSourceFile(library.fileName)).toBe(library);
  }, TIMEOUT);

  it('walks the folders of the project once a request and reads again no file that did not change', async () => {
    await project.analyze('<p>{title}</p>');
    const readDirectory = vi.spyOn(sys, 'readDirectory');
    const readFile = vi.spyOn(sys, 'readFile');
    try {
      const { analysis } = await project.analyze('<p>{title + 1}</p>');
      analysis!.languageService.getSemanticDiagnostics(analysis!.shimPath);
      resolveExportCandidates(project.path('src/app.html'));

      expect(readDirectory).toHaveBeenCalledOnce();
      expect(readFile.mock.calls.map(([path]) => path).filter(path => path.endsWith('.d.ts') || path.includes('/stubs/'))).toEqual([]);
    } finally {
      readDirectory.mockRestore();
      readFile.mockRestore();
    }
  }, TIMEOUT);

  it('reads in the next event a file changed on disk, also through an analysis made before', async () => {
    const { analysis } = await project.analyze('<p>{items.length}</p>');
    const { languageService, shimPath } = analysis!;
    const text = readFileSync(project.path('src/app.ts'), 'utf8');
    expect(languageService.getSemanticDiagnostics(shimPath)).toEqual([]);
    try {
      project.write('src/app.ts', text.replace('items =', 'rows ='));
      await new Promise(resolve => setImmediate(resolve));

      expect(languageService.getSemanticDiagnostics(shimPath)).not.toEqual([]);
    } finally {
      project.write('src/app.ts', text);
    }
  }, TIMEOUT);

  it('lists no template for a component of a compiled library or one without a template', async () => {
    project.write('src/plain.ts', 'import { WebComponent } from \'@xaendar/core\';\n@WebComponent({ selector: \'plain-button\', extends: \'button\' })\nexport class PlainButton extends HTMLButtonElement {}\n');
    project.write('node_modules/@acme/parts/package.json', JSON.stringify({ name: '@acme/parts', exports: { '.': { types: './public-api.d.ts' } }, xaendar: { manifest: './xaendar-manifest.json' } }));
    project.write('node_modules/@acme/parts/public-api.d.ts', 'export declare class Badge {}\n');
    project.write('node_modules/@acme/parts/xaendar-manifest.json', JSON.stringify({
      schemaVersion: 2, name: '@acme/parts', version: '1.0.0', xaendar: '1.0.0', ssr: false, selectors: ['parts-badge'],
      exports: { '.': { Badge: 'public-api#Badge' } },
      declarations: { 'public-api#Badge': { type: 'component', className: 'Badge', selector: 'parts-badge', module: '.', types: './public-api.d.ts', inputs: [], events: [] } }
    }));
    try {
      const { analysis } = await project.analyze('@import { PlainButton } from \'./plain\';\n@import { Badge } from \'@acme/parts\';\n<button is="plain-button"></button><parts-badge></parts-badge>');

      expect(analysis!.metadatas.map(({ selector }) => selector)).toEqual(['plain-button', 'parts-badge']);
      expect([...analysis!.dependencies].filter(path => path.endsWith('.html'))).toEqual([]);
    } finally {
      // The other specs list the components of the project
      rmSync(project.path('src/plain.ts'));
    }
  }, TIMEOUT);

  it('finds the components and the directives of a scope by their qualified selector, reporting a scope that cannot be read', async () => {
    project.write('src/scopes.ts', 'import { createScope } from \'@xaendar/core\';\nimport { Child } from \'./child\';\nimport { Tooltip } from \'./directives\';\nexport const legacy = createScope(\'legacy\', { elements: { \'old-child\': Child }, directives: { tip: Tooltip } });\nexport const broken = createScope(\'broken\', { elements: { \'old-child\': Tooltip } });\n');
    const { analysis } = await project.analyze('@import { legacy } from \'./scopes\';\n<legacy:old-child label="{title}" @@legacy:tip></old-child>');

    expect(analysis!.errors).toEqual([]);
    expect(analysis!.metadatas.map(({ selector }) => selector)).toEqual(['legacy:old-child', 'legacy:tip']);
    expect(analysis!.symbols).toEqual([expect.objectContaining({ local: 'legacy', scope: expect.objectContaining({ name: 'legacy' }) })]);
    expect(analysis!.typeCheck.text).toContain('(root.title) satisfies');

    const { analysis: broken } = await project.analyze('@import { broken } from \'./scopes\';\n<p></p>');
    expect(broken!.errors.map(({ message }) => message)).toEqual([expect.stringContaining('Element "old-child" of the scope "broken" is Tooltip, which is not a component')]);
  }, TIMEOUT);

  it('reads the members of the component shadowing a global, and the files declaring its base classes', async () => {
    project.write('src/shadowing.ts', 'import { ChildBase } from \'./child-base\';\nexport class Shadowing extends ChildBase { history = 1; }\nclass Other {}\n');
    const { analysis } = await analyzeTemplate(project.path('src/shadowing.html'), '{ history }', new Map([[project.path('src/shadowing.ts'), ['Shadowing']]]));

    expect(analysis!.typeCheck.text).toContain('root.history;');
    expect(analysis!.dependencies.has(normalizeFileName(project.path('src/child-base.ts')))).toBe(true);
  }, TIMEOUT);

  it('imports a component exported as default, or under another name, by the name it is exported as', async () => {
    project.write('src/defaults.ts', 'export default class Defaulted { title = \'\'; }\nclass Renamed { title = \'\'; }\nexport { Renamed as Other };\n');
    const { analysis } = await analyzeTemplate(project.path('src/defaults.html'), '{ title }', new Map([[project.path('src/defaults.ts'), ['Defaulted', 'Renamed']]]));
    const shim = analysis!.languageService.getProgram()!.getSourceFile(analysis!.shimPath)!;

    expect(shim.text).toContain('import { default as Defaulted, Other as Renamed } from \'./defaults\';');
    expect(analysis!.languageService.getSemanticDiagnostics(analysis!.shimPath)).toEqual([]);
  }, TIMEOUT);

  it('types the @let with the value of their expression, the ones reading a signal member of the component or a reactive import too', async () => {
    project.write('src/counter.ts', 'import type { Signal } from \'@xaendar/reactivity\';\nexport class Counter { count!: Signal<number>; }\n');
    project.write('src/store.ts', 'import type { Signal } from \'@xaendar/reactivity\';\nexport declare const total: Signal<number>;\n');
    const source = '@import { total } from \'./store\';\n@let doubled = count() * 2;\n@let sum = total() + 1;\n@let plain = 1;';
    const { analysis } = await analyzeTemplate(project.path('src/counter.html'), source, new Map([[project.path('src/counter.ts'), ['Counter']]]));
    const at = (text: string) => source.indexOf(text);

    expect(analysis!.symbols).toEqual([expect.objectContaining({ local: 'total', reactive: true })]);
    expect(analysis!.typeCheck.text).toContain(`const __let${at('@let doubled')} = root.count() * 2;`);
    expect(analysis!.typeCheck.text).toContain(`const __let${at('@let sum')} = total() + 1;`);
    expect(analysis!.typeCheck.text).toContain(`const __let${at('@let plain')} = 1;`);
  }, TIMEOUT);

  it('analyzes a template whose component file cannot be read, ignoring the namespace imports', async () => {
    const { analysis, error } = await analyzeTemplate(project.path('src/missing.html'), '@import { * as all } from \'./child\';\n<b></b>', new Map([[project.path('src/missing.ts'), ['Missing']]]));

    expect(error).toBeUndefined();
    expect(analysis!.imports).toEqual([]);
  }, TIMEOUT);

  it('returns the error of a template that cannot be parsed, without analysis when it never compiled', async () => {
    const path = project.path('src/broken.html');
    const { analysis, error, ast } = await analyzeTemplate(path, '<div>', new Map([[project.path('src/app.ts'), ['App']]]));

    expect(error).toBeInstanceOf(TemplateError);
    expect(analysis).toBeUndefined();
    expect(ast).toBeUndefined();
  }, TIMEOUT);

  it('keeps the last analysis while the template cannot be parsed, until it is removed', async () => {
    const components = new Map([[project.path('src/app.ts'), ['App']]]);
    const path = project.path('src/stale.html');
    const { analysis } = await analyzeTemplate(path, '<b>{ title }</b>', components);

    const failed = await analyzeTemplate(path, '<b>{ title }</b><div>', components);
    expect(failed.error).toBeInstanceOf(TemplateError);
    expect(failed.analysis).toBe(analysis);
    expect(failed.ast).toBeUndefined();

    removeTemplateAnalysis(path);
    expect((await analyzeTemplate(path, '<div>', components)).analysis).toBeUndefined();
  }, TIMEOUT);

  it('analyzes a template with the syntax of the compiler extensions of the project, which it keeps for every later reading of the tree', async () => {
    const registry = createRegistry([fakeExtension]);
    const source = '@import { Child } from \'./child\';\n@shout (title) { <my-child label="{loud}"></my-child> } @other { none }';
    const { analysis, error } = await project.analyze(source, registry);

    expect(error).toBeUndefined();
    expect(analysis!.registry).toBe(registry);
    expect(analysis!.typeCheck.text).toContain('const __shout');
    // Without the extension the block is an error, as in a project that has none
    expect((await project.analyze(source)).error).toBeInstanceOf(TemplateError);
  }, TIMEOUT);

  it('keeps the last analysis of a template for each set of extensions, and forgets all of them once it is removed', async () => {
    const components = new Map([[project.path('src/app.ts'), ['App']]]);
    const path = project.path('src/extended.html');
    const registry = createRegistry([fakeExtension]);
    const other = createRegistry([{ ...fakeExtension, name: 'other' }]);
    const plain = await analyzeTemplate(path, '<b>{ title }</b>', components);
    const extended = await analyzeTemplate(path, '@shout (title) { <b>{loud}</b> }', components, registry);

    const failed = await analyzeTemplate(path, '<b>{ title }</b><div>', components, registry);
    expect(failed.analysis).toBe(extended.analysis);
    expect(failed.registry).toBe(registry);
    expect((await analyzeTemplate(path, '<div>', components)).analysis).toBe(plain.analysis);
    expect((await analyzeTemplate(path, '<div>', components, other)).analysis).toBeUndefined();

    removeTemplateAnalysis(path);
    expect((await analyzeTemplate(path, '<div>', components, registry)).analysis).toBeUndefined();
    expect((await analyzeTemplate(path, '<div>', components)).analysis).toBeUndefined();
  }, TIMEOUT);

  it('analyzes the version of a template a completion is asked on beside its shim, without keeping it as the last analysis', async () => {
    const components = new Map([[project.path('src/app.ts'), ['App']]]);
    const path = project.path('src/completed.html');
    const { analysis } = await analyzeTemplate(path, '<b>{ title }</b>', components);

    const completion = await analyzeCompletionTemplate(path, '<b>{ items }</b>', components);
    expect(completion!.shimPath).toBe(`${project.path('src/app.ts')}.App.__completion__.ts`);
    expect(completion!.typeCheck.text).toContain('root.items');
    expect(analysis!.languageService.getProgram()!.getSourceFile(analysis!.shimPath)!.text).toContain('root.title');
    expect((await analyzeTemplate(path, '<div>', components)).analysis).toBe(analysis);
    expect(await analyzeCompletionTemplate(path, '<div>', components)).toBeUndefined();
  }, TIMEOUT);

  it('takes the shims of a template out of the program once it is removed, unless another template of the component has them', async () => {
    project.write('src/closed.ts', 'export class Closed { title = \'\'; }\n');
    const components = new Map([[project.path('src/closed.ts'), ['Closed']]]);
    const [path, other] = [project.path('src/closed.html'), project.path('src/closed-other.html')];
    const { analysis } = await analyzeTemplate(path, '<b>{ title }</b>', components);
    const shims = () => analysis!.languageService.getProgram()!.getSourceFiles().map(({ fileName }) => fileName).filter(fileName => fileName.startsWith(`${project.path('src/closed.ts')}.`));
    await analyzeCompletionTemplate(path, '<i>{ title }</i>', components);
    await analyzeTemplate(other, '<b>{ title }</b>', components);
    expect(shims()).toEqual([`${project.path('src/closed.ts')}.Closed.__completion__.ts`, `${project.path('src/closed.ts')}.Closed.__typecheck__.ts`]);

    removeTemplateAnalysis(path);
    expect(shims()).toEqual([`${project.path('src/closed.ts')}.Closed.__typecheck__.ts`]);
    removeTemplateAnalysis(other);
    expect(shims()).toEqual([]);
    removeTemplateAnalysis(other);
    expect(shims()).toEqual([]);
  }, TIMEOUT);

  it('replaces the shim of a template whose component is renamed', async () => {
    project.write('src/renamed.ts', 'export class Before { title = \'\'; }\nexport class After { title = \'\'; }\n');
    const path = project.path('src/renamed.html');
    const before = (await analyzeTemplate(path, '<b>{ title }</b>', new Map([[project.path('src/renamed.ts'), ['Before']]]))).analysis!;
    const after = (await analyzeTemplate(path, '<b>{ title }</b>', new Map([[project.path('src/renamed.ts'), ['After']]]))).analysis!;

    const program = after.languageService.getProgram()!;
    expect(program.getSourceFile(before.shimPath)).toBeUndefined();
    expect(program.getSourceFile(after.shimPath)).toBeDefined();
    removeTemplateAnalysis(path);
  }, TIMEOUT);

  it('analyzes a template with nodes failing type-checking, collecting the error of each of them', async () => {
    const source = '<my-unknown></my-unknown>\n<b>{ title }</b><my-other></my-other>';
    const { analysis, error, ast } = await project.analyze(source);

    expect(error).toBeUndefined();
    expect(analysis!.source).toBe(source);
    expect(ast).toBe(analysis!.ast);
    expect(analysis!.errors.map(failure => (failure as TemplateError).detail)).toEqual([
      'my-unknown selector is not associated to any WebComponent imported in the template, nor declared in customElements',
      'my-other selector is not associated to any WebComponent imported in the template, nor declared in customElements'
    ]);
    expect(analysis!.errors.map(failure => (failure as TemplateError).span.start)).toEqual([0, 42]);
    expect(analysis!.typeCheck.text).toContain('root.title');
  }, TIMEOUT);

  it('reads whether the project renders on the server from the nearest xaendar.json, and the members shadowing a global', async () => {
    project.write('src/ssr/xaendar.json', JSON.stringify({ ssr: { entry: 'src/entry-server' } }));
    project.write('src/shadowing.ts', 'export class Shadowing { history = 1; }\n');
    const components = new Map([[project.path('src/shadowing.ts'), ['Shadowing']]]);

    const { analysis } = await analyzeTemplate(project.path('src/ssr/a.html'), 'a', components);

    expect(analysis!.ssr).toBe(true);
    expect(analysis!.shadowingMembers).toEqual(expect.arrayContaining(['history', 'focus']));
    expect((await analyzeTemplate(project.path('src/b.html'), 'a', components)).analysis!.ssr).toBeUndefined();
  });

  it('checks the tags matching the customElements patterns of the nearest xaendar.json like native elements', async () => {
    project.write('src/external/xaendar.json', JSON.stringify({ customElements: ['sl-*'] }));
    project.write('src/external/external.ts', 'export class External { title = \'x\'; }\n');
    const source = '<sl-button label="{ title }"></sl-button><my-unknown></my-unknown>';
    const { analysis } = await analyzeTemplate(project.path('src/external/external.html'), source, new Map([[project.path('src/external/external.ts'), ['External']]]));

    expect(analysis!.errors.map(failure => (failure as TemplateError).detail)).toEqual([
      'my-unknown selector is not associated to any WebComponent imported in the template, nor declared in customElements'
    ]);
    expect(analysis!.typeCheck.text).toContain('root.title');
  }, TIMEOUT);

  it('imports a specifier naming neither a component nor a directive as a symbol, which the type-check imports from its module', async () => {
    const { analysis, error } = await project.analyze('@import { Missing, Child } from \'./child\';');

    expect(error).toBeUndefined();
    expect(analysis!.errors).toEqual([]);
    expect(analysis!.imports.map(({ metadata }) => metadata.className)).toEqual(['Child']);
    expect(analysis!.symbols).toEqual([expect.objectContaining({ imported: 'Missing', local: 'Missing', type: 'symbol', modulePath: project.path('src/child.ts'), reactive: false })]);
    expect(analysis!.typeCheck.text).toContain(`import { Missing } from '${project.path('src/child')}';`);
    expect(analysis!.dependencies.has(normalizeFileName(project.path('src/child.ts')))).toBe(true);
  }, TIMEOUT);

  it('reports a module that cannot be found on its path, even when only a namespace is imported from it, and goes on with the others', async () => {
    const { analysis } = await project.analyze('@import { Child } from \'./missing\';\n@import { Tooltip } from \'./directives\';');

    expect(analysis!.errors).toHaveLength(1);
    expect(analysis!.errors[0]).toBeInstanceOf(TemplateError);
    expect((analysis!.errors[0] as TemplateError).span).toEqual({ start: 24, end: 33 });
    expect(analysis!.errors[0].message).toBe('Cannot find module "./missing"');
    expect(analysis!.imports.map(({ metadata }) => metadata.className)).toEqual(['Tooltip']);

    const namespace = await project.analyze('@import { * as all } from "./missing";');
    expect((namespace.analysis!.errors[0] as TemplateError).span).toEqual({ start: 27, end: 36 });
  }, TIMEOUT);

  it('reports a component whose metadata cannot be extracted on its name', async () => {
    project.write('src/duplicated.ts', [
      'import { Property, WebComponent } from \'@xaendar/core\';',
      '@WebComponent({ selector: \'my-duplicated\', templateUrl: \'./duplicated.html\' })',
      'export class Duplicated {',
      '  @Property(0, { alias: \'b\' }) accessor a!: number;',
      '  @Property() accessor b!: number;',
      '}',
      ''
    ].join('\n'));
    const { analysis } = await project.analyze('@import { Duplicated } from \'./duplicated\';');

    expect((analysis!.errors[0] as TemplateError).span).toEqual({ start: 10, end: 20 });
    expect(analysis!.errors[0].message).toContain('A property identified by name b was already defined');
  }, TIMEOUT);

  it('extracts again the metadata of an invalidated file', async () => {
    const source = '@import { Child } from \'./child\';';
    const first = (await project.analyze(source)).analysis!.metadatas[0];

    invalidateTemplateMetadata(project.path('src/child.ts'));

    expect((await project.analyze(source)).analysis!.metadatas[0]).not.toBe(first);
  }, TIMEOUT);

  it('resolves a default import by its local name', async () => {
    const { analysis } = await project.analyze('@import { default as Child } from \'./child\';');

    expect(analysis!.imports.map(({ metadata }) => metadata.className)).toEqual(['Child']);
  }, TIMEOUT);

  it('finds the component and the imports of a template in a project resolving the modules as Node does', async () => {
    const other = createFixtureProject();
    try {
      const config = JSON.parse(readFileSync(other.path('tsconfig.json'), 'utf8'));
      delete config.compilerOptions.moduleResolution;
      config.compilerOptions.module = 'nodenext';
      other.write('tsconfig.json', JSON.stringify(config));
      other.write('package.json', '{ "type": "module" }');
      const { analysis } = await other.analyze('@import { Child } from \'./child\';\n<my-child label="{title}"></my-child>');

      expect(analysis!.errors).toEqual([]);
      expect(analysis!.languageService.getSemanticDiagnostics(analysis!.shimPath).map(({ messageText }) => messageText)).toEqual([]);
    } finally {
      getProjectLanguageService(other.path('tsconfig.json')).dispose();
      other.dispose();
    }
  }, TIMEOUT);

  it('keeps the analyses made before a change of the tsconfig.json working once a template is analyzed with the new options', async () => {
    const original = readFileSync(project.path('tsconfig.json'), 'utf8');
    try {
      const { analysis } = await project.analyze('<p>{ title }</p>');
      const config = JSON.parse(original);
      config.compilerOptions.noUnusedLocals = true;
      project.write('tsconfig.json', JSON.stringify(config));
      const { analysis: next } = await analyzeTemplate(project.path('src/other.html'), '<p>{ title }</p>', new Map([[project.path('src/app.ts'), ['App']]]));

      expect(next!.languageService.getProgram()!.getCompilerOptions().noUnusedLocals).toBe(true);
      expect(getTemplateHover(analysis!, 6)?.contents).toContain('title');
    } finally {
      project.write('tsconfig.json', original);
    }
  }, TIMEOUT);

  it('reads again the inputs and the events a component inherits once the file of its base class is invalidated', async () => {
    const original = readFileSync(project.path('src/child-base.ts'), 'utf8');
    const events = async () => [...(await project.analyze('@import { Child } from \'./child\';\n<my-child label="a"></my-child>')).analysis!.metadatas[0].events.keys()];
    try {
      expect(await events()).not.toContain('bumped');
      project.write('src/child-base.ts', original.replace('export class ChildBase {', 'export class ChildBase {\n  @Event() accessor bumped!: Output<void>;'));
      invalidateTemplateMetadata(project.path('src/child-base.ts'));

      expect(await events()).toContain('bumped');
    } finally {
      project.write('src/child-base.ts', original);
      invalidateTemplateMetadata(project.path('src/child-base.ts'));
    }
  }, TIMEOUT);

  it('resolves an import of a folder to its index file', async () => {
    project.write('src/units/index.ts', 'export const UNIT = \'kg\';\n');
    const { analysis } = await project.analyze('@import { UNIT } from \'./units\';\n<p>{ UNIT }</p>');

    expect(analysis!.errors).toEqual([]);
    expect(analysis!.symbols).toEqual([expect.objectContaining({ local: 'UNIT', modulePath: project.path('src/units/index.ts') })]);
  }, TIMEOUT);

  it('resolves the imports with the options of the tsconfig.json once it changes, e.g. a paths alias added', async () => {
    const original = readFileSync(project.path('tsconfig.json'), 'utf8');
    project.write('lib2/thing.ts', 'export const THING = 1;\n');
    const source = '@import { THING } from \'@lib2/thing\';\n<p>{ THING }</p>';
    try {
      expect((await project.analyze(source)).analysis!.errors.map(({ message }) => message)).toEqual(['Cannot find module "@lib2/thing"']);
      const config = JSON.parse(original);
      config.compilerOptions.paths['@lib2/*'] = ['./lib2/*'];
      project.write('tsconfig.json', JSON.stringify(config));

      expect((await project.analyze(source)).analysis!.errors).toEqual([]);
    } finally {
      project.write('tsconfig.json', original);
    }
  }, TIMEOUT);
});

describe('resolveTemplateImports', () => {
  it('resolves the symbols imported by the source, aliases and default imports included, even if the template cannot be parsed', async () => {
    const source = [
      '@import { Child, Media as M, * as all, Missing } from \'./child\';',
      '@import { Tooltip } from "./directives"',
      '@import { default as Media } from \'./directives\';',
      '<my-child'
    ].join('\n');
    const metadatas = await resolveTemplateImports(project.path('src/app.html'), source);

    expect(metadatas.map(({ selector }) => selector)).toEqual(['my-child', 'tooltip', 'media']);
  }, TIMEOUT);

  it('resolves nothing for a source without imports', async () => {
    expect(await resolveTemplateImports(project.path('src/app.html'), '<b></b>')).toEqual([]);
  }, TIMEOUT);
});

describe('resolveModuleMetadatas', () => {
  it('resolves the components and directives declared in a module, none if it cannot be resolved', async () => {
    const metadatas = await resolveModuleMetadatas(project.path('src/app.html'), './directives');

    expect(metadatas?.map(({ className }) => className)).toEqual(['Tooltip', 'Media']);
    expect(await resolveModuleMetadatas(project.path('src/app.html'), './missing')).toBeUndefined();
  }, TIMEOUT);
});

describe('resolveModuleExports', () => {
  it('lists the exports of a module with what they declare', () => {
    expect(resolveModuleExports(project.path('src/app.html'), './utils')?.map(({ name, kind }) => `${name}:${kind}`)).toEqual([
      'formatDate:function', 'title:function', 'default:function', 'Status:enum', 'Row:interface', 'LIMIT:const', 'Shape:class'
    ]);
  }, TIMEOUT);

  it('lists nothing for a module that cannot be resolved, is not in the program, or is not a module', () => {
    project.write('outside/module.ts', 'export const outside = 1;\n');
    project.write('src/script.ts', 'const local = 1;\n');

    expect(resolveModuleExports(project.path('src/app.html'), './missing')).toBeUndefined();
    expect(resolveModuleExports(project.path('src/app.html'), '../outside/module')).toBeUndefined();
    expect(resolveModuleExports(project.path('src/app.html'), './script')).toBeUndefined();
  }, TIMEOUT);
});

describe('resolveExportCandidates', () => {
  it('lists the exports of the files of the project, the declarations, specs and tests excluded', () => {
    project.write('src/helper.spec.ts', 'export const fromSpec = 1;\n');
    const candidates = resolveExportCandidates(project.path('src/app.html'))!;

    expect(candidates).toContainEqual({ fileName: project.path('src/utils.ts'), name: 'formatDate', kind: 'function' });
    expect(candidates.some(({ name }) => name === 'fromSpec')).toBe(false);
  }, TIMEOUT);
});

describe('resolveImportCandidates', () => {
  it('resolves the components and directives of the project, the component of the template excluded', async () => {
    const candidates = await resolveImportCandidates(project.path('src/app.html'));

    expect(candidates!.map(({ fileName, metadata }) => [fileName, metadata.className])).toEqual([
      [project.path('src/child.ts'), 'Child'],
      [project.path('src/directives.ts'), 'Tooltip'],
      [project.path('src/directives.ts'), 'Media']
    ]);
  }, TIMEOUT);

  it('resolves nothing when the project declares nothing but the component of the template, or nothing at all', async () => {
    const other = createFixtureProject();
    other.write('src/child.ts', 'export {};\n');
    other.write('src/directives.ts', 'export {};\n');
    expect(await resolveImportCandidates(other.path('src/app.html'))).toBeUndefined();

    other.write('src/app.ts', 'export {};\n');
    expect(await resolveImportCandidates(other.path('src/app.html'))).toBeUndefined();
    other.dispose();
  }, TIMEOUT);
});
