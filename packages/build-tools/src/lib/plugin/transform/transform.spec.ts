import type { CompileOptions, ComponentMetadata, TypeCheckTolerantResult } from '@xaendar/compiler';
import { readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createSourceFile, ScriptTarget, type ClassDeclaration } from 'typescript';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NodeCompilerHost } from '../../models/node-compiler-host/node-compiler-host.model';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';

vi.mock('node:fs/promises', () => ({
  readFile: vi.fn()
}));

vi.mock('@xaendar/compiler', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@xaendar/compiler')>();
  return {
    ...actual,
    compile: vi.fn(),
    extractComponentsMetadataFromSourceFile: vi.fn(),
    extractComponentMembers: vi.fn(),
    findHostDirectiveErrors: vi.fn(),
    findWebComponentErrors: vi.fn()
  };
});

vi.mock('@xaendar/language-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@xaendar/language-core')>();
  return {
    ...actual,
    createShim: vi.fn(),
    getImportConflictDiagnostics: vi.fn(),
    getBindingDiagnostics: vi.fn(),
    getLanguageService: vi.fn(),
    registerRealFile: vi.fn()
  };
});

vi.mock('../../registry/dependency-registry/dependency-registry', () => ({
  clearDependenciesForComponent: vi.fn(),
  registerDependency: vi.fn()
}));

vi.mock('../../utils/project-dependencies/project-dependencies.utils', () => ({
  collectProjectDependencies: vi.fn()
}));

vi.mock('../../utils/type-check/type-check.utils', () => ({
  collectFileDiagnostics: vi.fn(),
  formatTypeDiagnostics: vi.fn()
}));

vi.mock('../../registry/import-registry/import-registry', () => ({
  clearComponentToImports: vi.fn(),
  registerImport: vi.fn()
}));

vi.mock('../../registry/metadata-registry/metadata-registry', () => ({
  clearMetadataForFile: vi.fn(),
  registerMetadata: vi.fn()
}));

vi.mock('../../registry/style-registry/style-registry', () => ({
  clearStyleDependenciesForComponent: vi.fn(),
  registerStyleDependency: vi.fn()
}));

vi.mock('../../registry/shim-registry/shim-registry', () => ({
  registerShim: vi.fn(),
  removeShims: vi.fn()
}));

vi.mock('../../registry/template-registry/template-registry', () => ({
  registerTemplatePath: vi.fn(),
  removeComponentPath: vi.fn()
}));

vi.mock('../../models/type-check-queue/type-check-queue.model', () => ({
  TypeCheckQueue: vi.fn(function (this: Record<string, unknown>) {
    this.queueFile = vi.fn();
    this.queueTemplate = vi.fn();
    this.postpone = vi.fn();
    this.addFailure = vi.fn();
    this.clearFailure = vi.fn();
  })
}));

vi.mock('../plugin-utils/plugin.utils', () => ({
  claimSelectors: vi.fn(),
  createStyleModuleSpecifier: vi.fn(),
  createTemplateModuleSpecifier: vi.fn(),
  describeDiagnostic: vi.fn(),
  describeEventCheckDiagnostic: vi.fn(),
  describeTemplateWarning: vi.fn((_source: string, { message }: { message: string }) => `[Ln 1, Col 1] - ${message}`),
  extractImportedComponentPaths: vi.fn(),
  generateServerStyleModule: vi.fn(),
  generateServerTemplateModule: vi.fn(),
  generateStaticModule: vi.fn((paths: string[]) => `static: ${paths.join()}`),
  generateStyleModule: vi.fn(),
  generateTemplateModule: vi.fn(),
  getImportOrExtract: vi.fn(),
  getMetadataOrExtract: vi.fn(),
  injectDevSource: vi.fn(),
  injectTemplate: vi.fn()
}));

import { compile, extractComponentMembers, extractComponentsMetadataFromSourceFile, findHostDirectiveErrors, findWebComponentErrors, TemplateError } from '@xaendar/compiler';
import { createShim, getImportConflictDiagnostics, getLanguageService, registerRealFile } from '@xaendar/language-core';
import { TransformPluginContext } from 'rolldown';
import { CLIENT_STRATEGY, SERVER_STRATEGY } from '../../costants/plugin-strategies';
import { PRELOAD_HELPER_MODULE, PRELOAD_RETRY_CODE } from '../../costants/preload-retry';
import { TypeCheckQueue } from '../../models/type-check-queue/type-check-queue.model';
import { clearDependenciesForComponent, registerDependency } from '../../registry/dependency-registry/dependency-registry';
import { clearComponentToImports, registerImport } from '../../registry/import-registry/import-registry';
import { clearMetadataForFile, registerMetadata } from '../../registry/metadata-registry/metadata-registry';
import { registerShim, removeShims } from '../../registry/shim-registry/shim-registry';
import { clearStyleDependenciesForComponent, registerStyleDependency } from '../../registry/style-registry/style-registry';
import { registerTemplatePath, removeComponentPath } from '../../registry/template-registry/template-registry';
import { clearTransformRegistry, findFailedComponents, isTransformedFile } from '../../registry/transform-registry/transform-registry';
import { resolvePosixPath } from '../../utils/path/path.utils';
import { collectProjectDependencies } from '../../utils/project-dependencies/project-dependencies.utils';
import { collectFileDiagnostics } from '../../utils/type-check/type-check.utils';
import { claimSelectors, createStyleModuleSpecifier, createTemplateModuleSpecifier, describeDiagnostic, describeEventCheckDiagnostic, extractImportedComponentPaths, generateStaticModule, getImportOrExtract, getMetadataOrExtract, injectDevSource, injectTemplate } from '../plugin-utils/plugin.utils';
import { createTransformHook } from './transform';

/**
 * `compile` as the transform hook calls it: the overload type-checking the template only.
 */
const compileTypeCheck: (input: string, options: Pick<CompileOptions, 'baseDir' | 'shadowingMembers' | 'reactiveMembers' | 'customElements' | 'ssr' | 'cache'> & { tolerant: true }) => Promise<TypeCheckTolerantResult> = compile;

/**
 * Path of the component file the tests transform.
 */
const COMPONENT_PATH = '/src/foo/foo.xd.component.ts';
/**
 * The options Vite gives the transform hook with a module, which the hook does not read.
 */
const TRANSFORM_OPTIONS = { moduleType: 'ts' as const, rawId: COMPONENT_PATH, attributes: {} };
const SPAN = { start: 0, end: 0 };

/**
 * Program of the mocked language service.
 */
const PROGRAM = { getTypeChecker: () => undefined };

/**
 * Builds the metadata of the `FooComponent` fixture, with optional overrides.
 *
 * @param overrides - Fields to override on the default metadata.
 * @returns The component metadata.
 */
function createMetadata(overrides: Partial<ComponentMetadata> = {}): ComponentMetadata {
  return {
    type: 'component',
    className: 'FooComponent',
    modulePath: '/src/foo/foo.xd.component.ts',
    selector: 'foo-el',
    templateUrl: './foo.xd.component.html',
    properties: new Map(),
    events: new Map(),
    typescriptNodes: { klass: {}, decorator: { expression: { expression: { getText: () => 'Component' }, arguments: [] } } } as unknown as ComponentMetadata['typescriptNodes'],
    ...overrides
  };
}

/**
 * Builds a fresh `XaendarPluginState` with a mocked compiler host, for a test to assert on.
 *
 * @param overrides - `fileExists`/`readFile` implementations for the mocked host.
 * @returns The mocked plugin state.
 */
function createState(overrides: Partial<{ fileExists: (path: string) => boolean; readFile: (path: string) => string | undefined }> = {}): XaendarPluginState {
  const fileExists = overrides.fileExists ?? (() => true);
  const readFileFromHost = overrides.readFile ?? (() => 'template source');

  return {
    host: {
      fileExists: vi.fn(fileExists),
      readFile: vi.fn(readFileFromHost)
    } as unknown as NodeCompilerHost,
    compilerOptions: {} as XaendarPluginState['compilerOptions'],
    projectFileNames: ['/project/src/globals.d.ts'],
    customElements: [],
    strictEvents: true,
    security: { urls: 'warn' },
    styles: [],
    minifyStyles: false,
    isBuild: false,
    root: '/project',
    staticReport: false,
    logInfo: vi.fn(),
    setLogger: vi.fn(),
    logError: vi.fn(),
    strategies: { client: CLIENT_STRATEGY, server: SERVER_STRATEGY }
  };
}

/**
 * Builds a mocked `transform` hook plugin context (`warn`/`addWatchFile`/`error`, which throws as Vite's does).
 *
 * @param consumer - The consumer of the environment, the browser by default.
 * @param watchMode - Whether the build runs in the watch mode.
 * @returns The mocked plugin context.
 */
function createPluginContext(consumer: 'client' | 'server' = 'client', watchMode = false): TransformPluginContext {
  return {
    warn: vi.fn(),
    addWatchFile: vi.fn(),
    error: vi.fn((message: string) => { throw new Error(message); }),
    environment: { name: consumer === 'client' ? 'client' : 'ssr', config: { consumer } },
    meta: { watchMode }
  } as unknown as TransformPluginContext;
}

/**
 * Builds the plugin state of a build in the watch mode, which type-checks each template as it is served.
 *
 * @returns The mocked plugin state.
 */
function watchState(): XaendarPluginState {
  return { ...createState(), isBuild: true };
}

/**
 * Mocks a `compile()` call resolving to a `TypeCheckTolerantResult`, without errors unless given.
 *
 * @param typecheckBody - Fields to override on the default resolved result.
 */
function mockSuccessfulCompile(typecheckBody: Partial<TypeCheckTolerantResult> = {}) {
  vi.mocked(compileTypeCheck).mockResolvedValue({ mappingTable: new Map(), errors: [], ...typecheckBody } as TypeCheckTolerantResult);
}

/**
 * Mocks the shim/language service pair so that `getSemanticDiagnostics` reports no diagnostics.
 */
function mockNoDiagnostics() {
  vi.mocked(createShim).mockReturnValue({ path: '/virtual/foo.__typecheck__.ts', bodyLineOffset: 0 } as ReturnType<typeof createShim>);
  vi.mocked(getLanguageService).mockReturnValue({
    getSemanticDiagnostics: vi.fn().mockReturnValue([]),
    getProgram: vi.fn().mockReturnValue(PROGRAM)
  } as unknown as ReturnType<typeof getLanguageService>);
}

beforeEach(() => {
  vi.clearAllMocks();
  clearTransformRegistry();
  // clearAllMocks keeps the implementations: a test making the marking of a class throw must not leak into the next
  vi.mocked(injectDevSource).mockReset();
  vi.mocked(findWebComponentErrors).mockReturnValue([]);
  vi.mocked(findHostDirectiveErrors).mockReturnValue([]);
  vi.mocked(claimSelectors).mockResolvedValue(undefined);
  vi.mocked(extractImportedComponentPaths).mockReturnValue([]);
  vi.mocked(injectTemplate).mockImplementation(() => undefined);
  vi.mocked(extractComponentMembers).mockReturnValue({ reactiveMembers: ['count'], shadowingMembers: ['name'], dependencies: [] });
  vi.mocked(createTemplateModuleSpecifier).mockReturnValue('template-module');
  vi.mocked(createStyleModuleSpecifier).mockReturnValue('style-module');
  vi.mocked(collectProjectDependencies).mockReturnValue([]);
  vi.mocked(collectFileDiagnostics).mockReturnValue([]);
  mockSuccessfulCompile();
  mockNoDiagnostics();
});

describe('createTransformHook()', () => {
  it('leaves the code and its map as they are when the file is not a component file', async () => {
    const state = createState();
    const hook = createTransformHook(state);

    const result = await hook.call(createPluginContext(), 'const x = 1;', '/src/foo/util.ts', TRANSFORM_OPTIONS);

    expect(result).toBeNull();
    expect(readFile).not.toHaveBeenCalled();
  });

  it('makes the modules the browser loads tell the devtools their signals, with the option', async () => {
    const state = { ...createState(), devtools: true };
    const names = '\n;globalThis.__XAENDAR_DEVTOOLS__?.names("util", { count });';
    const run = (code: string, consumer?: 'client' | 'server') => createTransformHook(state).call(createPluginContext(consumer), code, '/src/foo/util.ts', TRANSFORM_OPTIONS);

    expect(await run('const count = signal(0);')).toEqual({ code: `const count = signal(0);${names}`, map: null });
    expect(await run('const count = 0;')).toBeNull();
    expect(await run('const count = signal(0);', 'server')).toBeNull();

    vi.mocked(findWebComponentErrors).mockReturnValueOnce([{ message: 'wrong', span: SPAN }]);
    vi.mocked(readFile).mockResolvedValueOnce('class Foo { }');
    expect(await createTransformHook(state).call(createPluginContext(), 'const count = signal(0);', COMPONENT_PATH, TRANSFORM_OPTIONS)).toEqual({ code: `const count = signal(0);${names.replace('util', 'foo.xd.component')}`, map: null });
  });

  it('reads the source of a TypeScript file mentioning WebComponent outside the component convention, leaving it as it is without components', async () => {
    vi.mocked(readFile).mockResolvedValue('import { WebComponent } from \'@xaendar/core\';');
    const state = createState();
    const hook = createTransformHook(state);

    const result = await hook.call(createPluginContext(), 'import { WebComponent } from "@xaendar/core";', '/src/foo/util.ts', TRANSFORM_OPTIONS);

    expect(result).toBeNull();
    expect(readFile).toHaveBeenCalledWith('/src/foo/util.ts', 'utf8');
    expect(findWebComponentErrors).toHaveBeenCalledWith(expect.objectContaining({ fileName: '/src/foo/util.ts' }), false, false, state.compilerOptions);
    expect(extractComponentsMetadataFromSourceFile).not.toHaveBeenCalled();
    expect(state.logError).not.toHaveBeenCalled();
  });

  it.each([
    ['virtual', '\0virtual:thing.ts'],
    ['read with a query', '/src/App.vue?vue&type=script&lang.ts']
  ])('leaves a module of another plugin %s untouched, reading nothing from the disk', async (_, id) => {
    const state = createState();
    const hook = createTransformHook(state);

    expect(await hook.call(createPluginContext(), 'export class A extends WebComponent {} export class B extends Directive {}', id, TRANSFORM_OPTIONS)).toBeNull();
    expect(readFile).not.toHaveBeenCalled();
    expect(TypeCheckQueue).not.toHaveBeenCalled();
    expect(state.logError).not.toHaveBeenCalled();
  });

  it('registers, in the dev server, the files each environment transforms, without the query of their module', async () => {
    const hook = createTransformHook(createState());

    await hook.call(createPluginContext(), 'const x = 1;', '/src/foo/util.ts', TRANSFORM_OPTIONS);
    await hook.call(createPluginContext(), 'export default "";', '/src/foo/notes.txt?raw', TRANSFORM_OPTIONS);
    await hook.call(createPluginContext('server'), 'const x = 1;', '/src/entry-server.ts', TRANSFORM_OPTIONS);
    await hook.call(createPluginContext(), '', '\0virtual:thing.ts', TRANSFORM_OPTIONS);

    expect(isTransformedFile('client', '/src/foo/util.ts')).toBe(true);
    expect(isTransformedFile('client', '/src/foo/notes.txt')).toBe(true);
    expect(isTransformedFile('client', '/src/foo/notes.txt?raw')).toBe(false);
    expect(isTransformedFile('ssr', '/src/entry-server.ts')).toBe(true);
    expect(isTransformedFile('client', '/src/entry-server.ts')).toBe(false);
    expect(isTransformedFile('ssr', '/src/foo/util.ts')).toBe(false);
    expect(isTransformedFile('client', '\0virtual:thing.ts')).toBe(false);
  });

  it('registers no file in a build, which reloads no page', async () => {
    const state = createState();
    state.isBuild = true;

    await createTransformHook(state).call(createPluginContext(), 'const x = 1;', '/src/foo/util.ts', TRANSFORM_OPTIONS);
    await createTransformHook(state).call(createPluginContext(), 'export default "";', '/src/foo/notes.txt?raw', TRANSFORM_OPTIONS);

    expect(isTransformedFile('client', '/src/foo/util.ts')).toBe(false);
    expect(isTransformedFile('client', '/src/foo/notes.txt')).toBe(false);
  });

  it('logs each component declared outside the component convention and returns null', async () => {
    vi.mocked(readFile).mockResolvedValue('@WebComponent({}) class A {}');
    vi.mocked(findWebComponentErrors).mockReturnValue([{ message: 'A must be declared in a file ending with .xd.component.ts', span: SPAN }, { message: 'B must be declared in a file ending with .xd.component.ts', span: SPAN }]);
    const state = createState();
    const hook = createTransformHook(state);

    const result = await hook.call(createPluginContext(), 'WebComponent(A)', '/src/foo/util.ts', TRANSFORM_OPTIONS);

    expect(result).toBeNull();
    expect(state.logError).toHaveBeenCalledWith('', 'A must be declared in a file ending with .xd.component.ts - /src/foo/util.ts:1:1');
    expect(state.logError).toHaveBeenCalledWith('', 'B must be declared in a file ending with .xd.component.ts - /src/foo/util.ts:1:1');
  });

  it('logs the options of a component that are not string literals and returns null, extracting no metadata', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(findWebComponentErrors).mockReturnValue([{ message: 'The templateUrl option of FooComponent must be a string literal', span: SPAN }]);
    const state = createState();
    const hook = createTransformHook(state);

    const result = await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(result).toBeNull();
    expect(findWebComponentErrors).toHaveBeenCalledWith(expect.objectContaining({ fileName: COMPONENT_PATH }), true, false, state.compilerOptions);
    expect(state.logError).toHaveBeenCalledWith('', `The templateUrl option of FooComponent must be a string literal - ${COMPONENT_PATH}:1:1`);
    expect(extractComponentsMetadataFromSourceFile).not.toHaveBeenCalled();
  });

  it('logs the host directives the runtime would reject, once the options can be read, extracting no metadata', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(findHostDirectiveErrors).mockReturnValue([{ message: 'FooComponent already has an input named "hint", which TipDirective cannot expose', span: SPAN }]);
    const state = createState();
    const hook = createTransformHook(state);

    const result = await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(result).toBeNull();
    expect(findHostDirectiveErrors).toHaveBeenCalledWith(expect.objectContaining({ fileName: COMPONENT_PATH }), state.compilerOptions);
    expect(state.logError).toHaveBeenCalledWith('', `FooComponent already has an input named "hint", which TipDirective cannot expose - ${COMPONENT_PATH}:1:1`);
    expect(extractComponentsMetadataFromSourceFile).not.toHaveBeenCalled();
  });

  it('does not check the host directives of a component whose options cannot be read', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(findWebComponentErrors).mockReturnValue([{ message: 'The templateUrl option of FooComponent must be a string literal', span: SPAN }]);

    await createTransformHook(createState()).call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(findHostDirectiveErrors).not.toHaveBeenCalled();
  });

  it('serves every TypeScript file at once in the dev server, queueing its type-check in the queue of the plugin', async () => {
    const state = createState();
    const hook = createTransformHook(state);

    expect(await hook.call(createPluginContext(), 'const x = 1;', '/src/foo/util.ts', TRANSFORM_OPTIONS)).toBeNull();
    await hook.call(createPluginContext(), 'const y = 1;', '/src/foo/other.ts', TRANSFORM_OPTIONS);

    expect(TypeCheckQueue).toHaveBeenCalledOnce();
    expect(TypeCheckQueue).toHaveBeenCalledWith(state);
    expect(state.typeCheckQueue!.queueFile).toHaveBeenNthCalledWith(1, '/src/foo/util.ts');
    expect(state.typeCheckQueue!.queueFile).toHaveBeenNthCalledWith(2, '/src/foo/other.ts');
    expect(getLanguageService).not.toHaveBeenCalled();
  });

  it('postpones the type-checks queued at every module the dev server serves, a virtual one or a stylesheet too', async () => {
    const state = createState();
    const hook = createTransformHook(state);

    await hook.call(createPluginContext(), 'const x = 1;', '/src/foo/util.ts', TRANSFORM_OPTIONS);
    expect(state.typeCheckQueue!.postpone).not.toHaveBeenCalled();
    await hook.call(createPluginContext(), 'export default "";', '\0virtual:thing', TRANSFORM_OPTIONS);
    await hook.call(createPluginContext(), '.a {}', '/src/foo/foo.css?inline', TRANSFORM_OPTIONS);

    expect(state.typeCheckQueue!.postpone).toHaveBeenCalledTimes(2);
    expect(state.typeCheckQueue!.queueFile).toHaveBeenCalledOnce();
  });

  it('does not type-check the files that are not TypeScript, nor any file in a build or for the specs of Vitest', async () => {
    const devHook = createTransformHook(createState());
    const buildState = createState();
    buildState.isBuild = true;
    const buildHook = createTransformHook(buildState);

    await devHook.call(createPluginContext(), 'export default "";', '/src/foo/foo.ts?raw', TRANSFORM_OPTIONS);
    await devHook.call(createPluginContext(), '.a {}', '/src/foo/foo.css', TRANSFORM_OPTIONS);
    await buildHook.call(createPluginContext(), 'const x = 1;', '/src/foo/util.ts', TRANSFORM_OPTIONS);
    await createTransformHook({ ...createState(), specs: true }).call(createPluginContext(), 'const x = 1;', '/src/foo/util.ts', TRANSFORM_OPTIONS);

    expect(TypeCheckQueue).not.toHaveBeenCalled();
  });

  it('compiles the components for the specs of Vitest without type-checking their templates, telling the ones that do not compile', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
    const state = { ...createState(), specs: true };
    const hook = createTransformHook(state);

    expect(await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS)).toEqual({ code: 'original code', map: expect.anything() });
    expect(createShim).not.toHaveBeenCalled();
    expect(TypeCheckQueue).not.toHaveBeenCalled();

    vi.mocked(compile).mockRejectedValueOnce(new Error('Unexpected token'));
    expect(await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS)).toBeNull();
    expect(state.logError).toHaveBeenCalledWith(expect.any(Error), expect.stringContaining('Failed to compile template'));
    expect(TypeCheckQueue).not.toHaveBeenCalled();
  });

  it('leaves the code and its map as they are when no component metadata could be extracted (undefined map)', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(undefined);
    const state = createState();
    const hook = createTransformHook(state);

    const result = await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(result).toBeNull();
  });

  it('leaves the code and its map as they are when the extracted metadata map is empty', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map());
    const state = createState();
    const hook = createTransformHook(state);

    const result = await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(result).toBeNull();
  });

  it('logs an error and returns null when a selector is already used by another component, registering no metadata', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    const metadata = createMetadata();
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', metadata]]));
    vi.mocked(claimSelectors).mockResolvedValue('selector conflict');
    const state = createState();
    const hook = createTransformHook(state);

    const result = await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(result).toBeNull();
    expect(claimSelectors).toHaveBeenCalledWith(metadata);
    expect(state.logError).toHaveBeenCalledWith('', 'selector conflict');
    expect(registerMetadata).not.toHaveBeenCalled();
    expect(compile).not.toHaveBeenCalled();
  });

  it('claims the selector and registers the metadata of each component', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    const metadata = createMetadata();
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', metadata]]));
    const hook = createTransformHook(createState());

    await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(claimSelectors).toHaveBeenCalledWith(metadata);
    expect(registerMetadata).toHaveBeenCalledWith('FooComponent', metadata);
  });

  it('registers a customized built-in element without a template, compiling and injecting nothing for it', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    const metadata = createMetadata({ extends: 'button', templateUrl: undefined });
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', metadata]]));
    const state = createState({ fileExists: () => false });

    const result = await createTransformHook(state).call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(registerMetadata).toHaveBeenCalledWith('FooComponent', metadata);
    expect(state.logError).not.toHaveBeenCalled();
    expect(compile).not.toHaveBeenCalled();
    expect(result).not.toBeNull();
  });

  it('tells the dev server the component it could not compile, until it compiles it', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
    let exists = false;
    const hook = createTransformHook(createState({ fileExists: () => exists }));

    await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);
    expect(findFailedComponents()).toEqual(new Set([COMPONENT_PATH]));

    exists = true;
    await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);
    expect(findFailedComponents()).toEqual(new Set());
  });

  it('shows over the pages of the dev server why a component could not be compiled, forgetting it as the component is compiled again', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
    const state = createState({ fileExists: () => false });
    const hook = createTransformHook(state);

    await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);
    const { addFailure, clearFailure } = state.typeCheckQueue!;
    expect(clearFailure).toHaveBeenCalledExactlyOnceWith(COMPONENT_PATH);
    expect(addFailure).toHaveBeenCalledExactlyOnceWith(COMPONENT_PATH, vi.mocked(state.logError).mock.calls[0][1]);

    // The server compiles the same component
    await hook.call(createPluginContext('server'), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);
    expect(state.logError).toHaveBeenCalledTimes(2);
    expect(addFailure).toHaveBeenCalledOnce();

    vi.mocked(state.host.fileExists).mockReturnValue(true);
    vi.mocked(compile).mockRejectedValueOnce(new SyntaxError('Unclosed brace'));
    await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);
    expect(addFailure).toHaveBeenLastCalledWith(COMPONENT_PATH, expect.stringMatching(/^Failed to compile template - .+\nSyntaxError: Unclosed brace$/));
  });

  it('warns about an input named like an attribute every element reflects, only in the environment type-checking', async () => {
    vi.mocked(readFile).mockResolvedValue('@WebComponent({ selector: \'foo-el\', templateUrl: \'./foo.xd.component.html\' })\nclass FooComponent {\n  @Property(\'\') public accessor title!: InputSignal<string>;\n}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map());
    const client = createPluginContext();
    const server = createPluginContext('server');

    await createTransformHook(createState()).call(client, 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);
    await createTransformHook(createState()).call(server, 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(client.warn).toHaveBeenCalledWith(`The input "title" of FooComponent has the name of an attribute every element reflects: title="…" on its element sets the input, so the native attribute is written with attr.title="…" - ${COMPONENT_PATH}:3:33`);
    expect(server.warn).not.toHaveBeenCalled();
  });

  it('logs an error and returns null when the template file cannot be found', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    const metadata = createMetadata();
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', metadata]]));
    const state = createState({ fileExists: () => false });
    const hook = createTransformHook(state);
    const ctx = createPluginContext();

    const result = await hook.call(ctx, 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(result).toBeNull();
    expect(state.logError).toHaveBeenCalledWith('', `Could not find template at ${resolvePosixPath(dirname(COMPONENT_PATH), './foo.xd.component.html')}`);
    expect(ctx.warn).not.toHaveBeenCalled();
  });

  it('logs an error and returns null when the style file cannot be found, registering it so that creating it compiles the component again', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata({ styleUrls: ['./missing.css'] })]]));
    const state = createState({ fileExists: path => !path.includes('missing') });
    const hook = createTransformHook(state);

    const result = await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    const stylePath = resolvePosixPath(dirname(COMPONENT_PATH), './missing.css');
    expect(result).toBeNull();
    expect(state.logError).toHaveBeenCalledWith('', `Could not find style at ${stylePath}`);
    expect(registerStyleDependency).toHaveBeenCalledWith(stylePath, COMPONENT_PATH);
    expect(createStyleModuleSpecifier).not.toHaveBeenCalled();
  });

  it('lets the dev server load the template and the stylesheets of the component, missing or not, a build needing no list', async () => {
    const templatePath = resolvePosixPath(dirname(COMPONENT_PATH), './foo.xd.component.html');
    for (const isBuild of [false, true]) {
      vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
      vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', { ...createMetadata(), styleUrls: ['./foo.css'] }]]));
      const state = { ...createState(), isBuild, styles: ['src/theme.css'] };

      await createTransformHook(state).call(createPluginContext(), 'class FooComponent {}', COMPONENT_PATH, TRANSFORM_OPTIONS);

      expect(state.moduleFiles).toEqual(isBuild ? undefined : new Set([templatePath, resolvePosixPath('/project', 'src/theme.css'), resolvePosixPath(dirname(COMPONENT_PATH), './foo.css')]));
    }
  });

  it('registers a missing template without watching it, so that creating it compiles the component again', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
    const hook = createTransformHook(createState({ fileExists: () => false }));
    const ctx = createPluginContext();

    await hook.call(ctx, 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    const templatePath = resolvePosixPath(dirname(COMPONENT_PATH), './foo.xd.component.html');
    expect(registerTemplatePath).toHaveBeenCalledWith(templatePath, COMPONENT_PATH);
    expect(ctx.addWatchFile).not.toHaveBeenCalled();
  });

  it('clears stale registry entries before processing the component', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    const metadata = createMetadata();
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', metadata]]));
    const state = createState();
    const hook = createTransformHook(state);

    await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(clearMetadataForFile).toHaveBeenCalledWith(COMPONENT_PATH);
    expect(clearComponentToImports).toHaveBeenCalledWith(COMPONENT_PATH);
    expect(clearStyleDependenciesForComponent).toHaveBeenCalledWith(COMPONENT_PATH);
    expect(clearDependenciesForComponent).toHaveBeenCalledWith(COMPONENT_PATH);
    expect(removeComponentPath).toHaveBeenCalledWith(COMPONENT_PATH);
    expect(removeShims).toHaveBeenCalledWith(COMPONENT_PATH);
  });

  it('keeps the shims and the dependencies of the file in the environment of the server, which checks no template', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
    const state = { ...createState(), strategies: { client: SERVER_STRATEGY, server: SERVER_STRATEGY } } as unknown as XaendarPluginState;

    await createTransformHook(state).call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(removeShims).not.toHaveBeenCalled();
    expect(registerShim).not.toHaveBeenCalled();
    expect(clearDependenciesForComponent).not.toHaveBeenCalled();
  });

  it('type-checks the template with the registry of the compiler extensions of the project', async () => {
    const metadata = createMetadata();
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', metadata]]));
    const registry = { isEmpty: false, key: 'ext', moduleChecks: [] };
    const state = { ...createState(), extensions: { extensions: [], registry, fingerprint: 'x', sources: [] } } as unknown as XaendarPluginState;

    await createTransformHook(state).call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(compile).toHaveBeenCalledWith('template source', expect.objectContaining({ extensions: registry }));
    expect(extractComponentMembers).toHaveBeenCalledWith(expect.anything(), metadata.typescriptNodes.klass, state.compilerOptions, registry);
  });

  it('compiles the module of static components for the browser to the imports of what they render and their classes, once checked', async () => {
    const metadata = createMetadata();
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', metadata]]));
    const state = { ...createState(), staticComponents: { modules: new Map([[COMPONENT_PATH, ['/src/bar.ts']]]) } } as unknown as XaendarPluginState;
    const hook = createTransformHook(state);

    expect(await hook.call(createPluginContext(), 'class FooComponent {}', COMPONENT_PATH, TRANSFORM_OPTIONS)).toEqual({ code: 'static: /src/bar.ts', map: { mappings: '' } });
    expect(compile).toHaveBeenCalled();
    expect([...vi.mocked(generateStaticModule).mock.calls[0][1]!]).toEqual([metadata]);
  });

  it('compiles a module that is not of static components as any other one', async () => {
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
    const state = { ...createState(), staticComponents: { modules: new Map() } } as unknown as XaendarPluginState;

    await createTransformHook(state).call(createPluginContext(), 'class FooComponent {}', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(generateStaticModule).not.toHaveBeenCalled();
  });

  it('compiles the module of static components as any other one for the server', async () => {
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
    const state = { ...createState(), strategies: { client: SERVER_STRATEGY, server: SERVER_STRATEGY }, staticComponents: { modules: new Map([[COMPONENT_PATH, []]]) } } as unknown as XaendarPluginState;

    await createTransformHook(state).call(createPluginContext(), 'class FooComponent {}', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(generateStaticModule).not.toHaveBeenCalled();
  });

  it('watches the template and registers imported components that exist on disk', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    const metadata = createMetadata();
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', metadata]]));
    vi.mocked(extractImportedComponentPaths).mockReturnValue(['/src/foo/existing.xd.component.ts', '/src/foo/missing.xd.component.ts']);
    const state = createState({
      fileExists: (p) => !p.includes('missing')
    });
    const hook = createTransformHook(state);
    const ctx = createPluginContext();

    await hook.call(ctx, 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    const templatePath = resolvePosixPath(dirname(COMPONENT_PATH), './foo.xd.component.html');
    expect(ctx.addWatchFile).toHaveBeenCalledWith(templatePath);
    expect(registerTemplatePath).toHaveBeenCalledWith(templatePath, COMPONENT_PATH);
    // Registry keys must be posix, to match the Vite ids received by watchChange
    expect(registerTemplatePath).toHaveBeenCalledWith(expect.not.stringContaining('\\'), COMPONENT_PATH);
    expect(ctx.addWatchFile).toHaveBeenCalledWith('/src/foo/existing.xd.component.ts');
    expect(registerImport).toHaveBeenCalledWith('/src/foo/existing.xd.component.ts', COMPONENT_PATH);
    expect(ctx.addWatchFile).not.toHaveBeenCalledWith('/src/foo/missing.xd.component.ts');
    expect(registerImport).not.toHaveBeenCalledWith('/src/foo/missing.xd.component.ts', COMPONENT_PATH);
  });

  it('imports no style module when the component has no styleUrl', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    const metadata = createMetadata();
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', metadata]]));
    const state = createState();
    const hook = createTransformHook(state);

    await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(createStyleModuleSpecifier).not.toHaveBeenCalled();
    expect(registerStyleDependency).not.toHaveBeenCalled();
    expect(injectTemplate).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.any(Map), 'FooComponent', 'template-module', CLIENT_STRATEGY.registration, undefined, undefined);
  });

  it('only type-checks the template, leaving the render function to the template module', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    const metadata = createMetadata();
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', metadata]]));
    const state = createState();
    const hook = createTransformHook(state);

    await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    const templatePath = resolvePosixPath(dirname(COMPONENT_PATH), './foo.xd.component.html');
    expect(compile).toHaveBeenCalledWith('template source', { baseDir: dirname(templatePath), tolerant: true, shadowingMembers: ['name'], reactiveMembers: ['count'], customElements: [], ssr: false, strictEvents: true, security: { urls: 'warn' }, cache: expect.any(Object) });
    // The baseDir resolves the @import paths used as metadata owner file keys, which are posix
    expect(compile).toHaveBeenCalledWith('template source', { baseDir: expect.not.stringContaining('\\'), tolerant: true, shadowingMembers: ['name'], reactiveMembers: ['count'], customElements: [], ssr: false, strictEvents: true, security: { urls: 'warn' }, cache: expect.any(Object) });
    expect(createTemplateModuleSpecifier).toHaveBeenCalledWith(templatePath, ['count'], ['name']);
  });

  it('tells the type-check that the project renders on the server, which accepts the @hydrate and @client blocks', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
    const hook = createTransformHook({ ...createState(), ssr: { entry: '/src/entry-server.ts' } });

    await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(compile).toHaveBeenCalledWith('template source', expect.objectContaining({ ssr: true }));
    expect(findWebComponentErrors).toHaveBeenCalledWith(expect.anything(), true, true, expect.anything());
  });

  it('does not tell the type-check that the server renders the template of a component left to the browser', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', { ...createMetadata(), clientOnly: {} }]]));
    const hook = createTransformHook({ ...createState(), ssr: { entry: '/src/entry-server.ts' } });

    await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(compile).toHaveBeenCalledWith('template source', expect.objectContaining({ ssr: undefined }));
  });

  it('compiles a component of a library of the workspace with the options of the library', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
    const library = { name: '@acme/ui', root: dirname(dirname(COMPONENT_PATH)), entry: '/src/public-api.ts', ssr: true, customElements: ['sl-*'], strictEvents: false };
    const hook = createTransformHook({ ...createState(), styles: ['src/base.css'], libraries: [library] });

    await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    // A library declares no security, and its templates are checked with the defaults, whatever the project allows
    expect(compile).toHaveBeenCalledWith('template source', expect.objectContaining({ customElements: ['sl-*'], ssr: true, strictEvents: false, security: undefined }));
    expect(findWebComponentErrors).toHaveBeenCalledWith(expect.anything(), true, true, expect.anything());
    // A library shares its styles with its own stylesheets: the ones of the project never reach it
    expect(injectTemplate).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.any(Map), 'FooComponent', 'template-module', CLIENT_STRATEGY.registration, undefined, undefined);
  });

  it('rejects in a library not rendering on the server what only the server reads, whatever the project does', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
    const library = { name: '@acme/ui', root: dirname(dirname(COMPONENT_PATH)), entry: '/src/public-api.ts', ssr: false, customElements: [] };
    const hook = createTransformHook({ ...createState(), ssr: { entry: '/src/entry-server.ts' }, libraries: [library] });

    await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(compile).toHaveBeenCalledWith('template source', expect.objectContaining({ customElements: [], ssr: false, strictEvents: true }));
    expect(findWebComponentErrors).toHaveBeenCalledWith(expect.anything(), true, false, expect.anything());
  });

  it('extracts the metadata of the component and of the imported ones with the project compiler options', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
    const state = createState();
    const hook = createTransformHook(state);

    await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);
    await vi.mocked(compile).mock.calls[0][1].cache?.getOrInsert('Bar', '/src/bar.ts');
    await vi.mocked(compile).mock.calls[0][1].cache?.getImport('format', 'fmt', '/src', './format');

    expect(extractComponentsMetadataFromSourceFile).toHaveBeenCalledWith(expect.anything(), state.compilerOptions);
    expect(getMetadataOrExtract).toHaveBeenCalledWith('Bar', '/src/bar.ts', state.compilerOptions);
    expect(getImportOrExtract).toHaveBeenCalledWith('format', 'fmt', '/src', './format', state.compilerOptions, undefined);
  });

  it('extracts the signal members with the project compiler options, watching and registering the base class files they depend on', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    const metadata = createMetadata();
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', metadata]]));
    vi.mocked(extractComponentMembers).mockReturnValue({ reactiveMembers: ['count'], shadowingMembers: [], dependencies: ['/src/base.ts', '/node_modules/lib/index.d.ts', '/src/missing.ts'] });
    const state = createState();
    vi.mocked(state.host.fileExists).mockImplementation(path => path !== '/src/missing.ts');
    const hook = createTransformHook(state);
    const ctx = createPluginContext();

    await hook.call(ctx, 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(extractComponentMembers).toHaveBeenCalledWith(expect.anything(), metadata.typescriptNodes.klass, state.compilerOptions, undefined);
    expect(ctx.addWatchFile).toHaveBeenCalledWith('/src/base.ts');
    expect(ctx.addWatchFile).toHaveBeenCalledWith('/node_modules/lib/index.d.ts');
    expect(registerDependency).toHaveBeenCalledWith('/src/base.ts', COMPONENT_PATH);
    expect(registerDependency).toHaveBeenCalledWith('/node_modules/lib/index.d.ts', COMPONENT_PATH);
    // The one of a base class not written yet: compiled again once it is created
    expect(ctx.addWatchFile).not.toHaveBeenCalledWith('/src/missing.ts');
    expect(registerDependency).toHaveBeenCalledWith('/src/missing.ts', COMPONENT_PATH);
  });

  it('imports the style module of the styleUrl, leaving its compilation to the style module', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    const metadata = createMetadata({ styleUrls: ['./foo.css'] });
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', metadata]]));
    const state = createState();
    const hook = createTransformHook(state);
    const ctx = createPluginContext();

    await hook.call(ctx, 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    const stylePath = resolvePosixPath(dirname(COMPONENT_PATH), './foo.css');
    expect(createStyleModuleSpecifier).toHaveBeenCalledWith(stylePath);
    expect(registerStyleDependency).toHaveBeenCalledWith(stylePath, COMPONENT_PATH);
    // Registry keys must be posix, to match the Vite ids received by watchChange
    expect(registerStyleDependency).toHaveBeenCalledWith(expect.not.stringContaining('\\'), COMPONENT_PATH);
    expect(state.host.readFile).not.toHaveBeenCalledWith(stylePath);
    expect(ctx.addWatchFile).not.toHaveBeenCalledWith(stylePath);
    expect(injectTemplate).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.any(Map), 'FooComponent', 'template-module', CLIENT_STRATEGY.registration, ['style-module'], undefined);
  });

  it('imports the styles of the project before the ones of a component of the project, and none for a component without styleUrl', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(createStyleModuleSpecifier).mockImplementation(path => `style:${path}`);
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata({ styleUrls: ['./a.css', './b.css'] })]]));
    const state = { ...createState(), styles: ['src/base.css'] };

    await createTransformHook(state).call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    const folder = dirname(COMPONENT_PATH);
    expect(injectTemplate).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.any(Map), 'FooComponent', 'template-module', CLIENT_STRATEGY.registration, [`style:${resolvePosixPath('/project', 'src/base.css')}`, `style:${resolvePosixPath(folder, './a.css')}`, `style:${resolvePosixPath(folder, './b.css')}`], undefined);
  });

  it('injects the modules compiled for the server with the strategy of the server, type-checking nothing', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata({ styleUrls: ['./foo.css'] })]]));

    const result = await createTransformHook(createState()).call(createPluginContext('server'), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(injectTemplate).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.any(Map), 'FooComponent', 'template-module', SERVER_STRATEGY.registration, ['style-module'], undefined);
    expect(compile).not.toHaveBeenCalled();
    expect(collectFileDiagnostics).not.toHaveBeenCalled();
    expect(registerRealFile).not.toHaveBeenCalled();
    expect(createShim).not.toHaveBeenCalled();
    expect(result).toEqual(expect.objectContaining({ code: 'original code' }));
  });

  describe('in the specs of Vitest', () => {
    /**
     * The registration of the render of the server, imported under another name than the one of the browser.
     */
    const SPEC_SERVER_REGISTRATION = { ...SERVER_STRATEGY.registration, renderName: 'serverRender' };

    beforeEach(() => {
      vi.mocked(createTemplateModuleSpecifier).mockImplementation((path, signals, shadowing, server) => `template:${path}:${signals}:${shadowing}${server ? ':server' : ''}`);
      vi.mocked(createStyleModuleSpecifier).mockImplementation((path, server) => `style:${path}${server ? ':server' : ''}`);
      vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    });

    it('registers both renders on the class of a component rendering on the server, in the browser, the one of the server from the modules compiled for it', async () => {
      vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata({ styleUrls: ['./foo.css'] })]]));
      const state = { ...createState(), ssr: { entry: '/src/entry-server.ts' }, styles: ['src/base.css'], specs: true };

      await createTransformHook(state).call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

      const templatePath = resolvePosixPath(dirname(COMPONENT_PATH), './foo.xd.component.html');
      const stylePaths = [resolvePosixPath('/project', 'src/base.css'), resolvePosixPath(dirname(COMPONENT_PATH), './foo.css')];
      expect(injectTemplate).toHaveBeenCalledTimes(2);
      expect(injectTemplate).toHaveBeenNthCalledWith(1, expect.anything(), expect.anything(), expect.any(Map), 'FooComponent', `template:${templatePath}:count:name`, CLIENT_STRATEGY.registration, stylePaths.map(path => `style:${path}`), undefined);
      expect(injectTemplate).toHaveBeenNthCalledWith(2, expect.anything(), expect.anything(), vi.mocked(injectTemplate).mock.calls[0][2], 'FooComponent', `template:${templatePath}:count:name:server`, SPEC_SERVER_REGISTRATION, stylePaths.map(path => `style:${path}:server`));
      // The browser type-checks the template once, as anywhere else
      expect(compile).toHaveBeenCalledOnce();
    });

    it('imports no style module of the server for a component without stylesheet', async () => {
      vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
      const library = { name: '@acme/ui', root: dirname(dirname(COMPONENT_PATH)), entry: '/src/public-api.ts', ssr: true, customElements: [] };
      const state = { ...createState(), strategies: { client: CLIENT_STRATEGY, server: SERVER_STRATEGY }, libraries: [library], specs: true };

      await createTransformHook(state).call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

      expect(injectTemplate).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), expect.any(Map), 'FooComponent', expect.stringMatching(/:server$/), SPEC_SERVER_REGISTRATION, undefined);
    });

    it('registers the render of the browser alone for a component rendering only there, or outside of the specs', async () => {
      vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
      const library = { name: '@acme/ui', root: dirname(dirname(COMPONENT_PATH)), entry: '/src/public-api.ts', ssr: false, customElements: [] };
      const ssr = { entry: '/src/entry-server.ts' };

      // A library of the workspace not rendering on the server, whatever the project does
      await createTransformHook({ ...createState(), ssr, libraries: [library], specs: true }).call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);
      // A project not rendering on the server
      await createTransformHook({ ...createState(), specs: true }).call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);
      // The server of a project not rendering there, with a library of the workspace rendering there
      await createTransformHook({ ...createState(), strategies: { client: CLIENT_STRATEGY, server: CLIENT_STRATEGY }, libraries: [{ ...library, ssr: true }], specs: true }).call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);
      // Outside of the specs
      await createTransformHook({ ...createState(), ssr }).call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

      expect(injectTemplate).toHaveBeenCalledTimes(4);
      for (const call of vi.mocked(injectTemplate).mock.calls) {
        expect(call[5]).toBe(CLIENT_STRATEGY.registration);
      }
    });

    it('registers the render of the server alone in the server environment of the specs (a spec file of the node environment)', async () => {
      vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));

      await createTransformHook({ ...createState(), ssr: { entry: '/src/entry-server.ts' }, specs: true }).call(createPluginContext('server'), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

      expect(injectTemplate).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.anything(), expect.any(Map), 'FooComponent', expect.not.stringMatching(/:server$/), SERVER_STRATEGY.registration, undefined, undefined);
    });
  });

  it('logs an error and returns null when template compilation throws', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    const metadata = createMetadata();
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', metadata]]));
    vi.mocked(compile).mockRejectedValue(new Error('boom'));
    const state = createState();
    const hook = createTransformHook(state);

    const result = await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(result).toBeNull();
    expect(state.logError).toHaveBeenCalledWith(expect.any(Error), expect.stringContaining('Failed to compile template'));
  });

  it('shows every error of a template in the dev server, checking its types too, and returns null', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
    mockSuccessfulCompile({ errors: [new Error('first'), new Error('second')] });
    const state = createState();

    expect(await createTransformHook(state).call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS)).toBeNull();
    expect(state.typeCheckQueue!.addFailure).toHaveBeenCalledTimes(2);
    expect(state.typeCheckQueue!.queueTemplate).toHaveBeenCalledOnce();
    expect(findFailedComponents()).toEqual(new Set([COMPONENT_PATH]));
    expect(state.failedTemplates).toBeUndefined();
  });

  it('logs an error and returns null when injecting the template throws', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    const metadata = createMetadata();
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', metadata]]));
    vi.mocked(injectTemplate).mockImplementation(() => { throw new Error('inject failed'); });
    const state = createState();
    const hook = createTransformHook(state);

    const result = await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(result).toBeNull();
    expect(state.logError).toHaveBeenCalledWith(expect.any(Error), expect.stringContaining('Failed to inject template into component'));
  });

  it('gives the shim the name the module exports the class as, default included', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}\nexport default FooComponent;');
    const metadata = createMetadata({ typescriptNodes: { ...createMetadata().typescriptNodes, klass: { name: { text: 'FooComponent' } } } as ComponentMetadata['typescriptNodes'] });
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', metadata]]));
    const hook = createTransformHook(createState());

    await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(createShim).toHaveBeenCalledWith(new Map([[COMPONENT_PATH, [{ name: 'FooComponent', exportName: 'default' }]]]), expect.any(Object));
  });

  it('registers the real file and the shim, serving the component at once in the dev server, its template checked by the queue', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    const metadata = createMetadata();
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', metadata]]));
    const state = createState();
    const hook = createTransformHook(state);

    expect(await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS)).toEqual({ code: 'original code', map: expect.anything() });

    expect(registerRealFile).toHaveBeenCalledWith(COMPONENT_PATH);
    expect(createShim).toHaveBeenCalledWith(new Map([[COMPONENT_PATH, [{ name: 'FooComponent', exportName: 'FooComponent' }]]]), expect.any(Object));
    expect(registerShim).toHaveBeenCalledWith(COMPONENT_PATH, '/virtual/foo.__typecheck__.ts');
    expect(state.typeCheckQueue!.queueTemplate).toHaveBeenCalledWith(expect.objectContaining({ componentPath: COMPONENT_PATH, shimPath: '/virtual/foo.__typecheck__.ts' }));
    expect(getLanguageService).not.toHaveBeenCalled();
  });

  it('marks the class with its file in the dev server, so that the file evaluated again replaces it, and not in a build', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));

    await createTransformHook(createState()).call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);
    expect(injectDevSource).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'FooComponent', COMPONENT_PATH);

    vi.mocked(injectDevSource).mockClear();
    await createTransformHook(watchState()).call(createPluginContext('client', true), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);
    expect(injectDevSource).not.toHaveBeenCalled();
  });

  it('logs an error and returns null when marking the class with its file throws', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
    vi.mocked(injectDevSource).mockImplementationOnce(() => {
      throw 'no static block';
    });
    const state = createState();

    expect(await createTransformHook(state).call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS)).toBeNull();
    expect(state.logError).toHaveBeenCalledWith('no static block', `Failed to mark the class of ${COMPONENT_PATH}`);
  });

  describe('directives', () => {
    const DIRECTIVE_PATH = '/src/tip/tip.directive.ts';
    const DIRECTIVE_SOURCE = '@Directive({ selector: \'tip\' })\nexport class TipDirective {}\n@Directive({ selector: \'hint\' })\nclass HintDirective {}';

    it('marks the classes of the directives of a file with their file in the dev server, so that the file evaluated again replaces them', async () => {
      vi.mocked(readFile).mockResolvedValue(DIRECTIVE_SOURCE);
      vi.mocked(injectDevSource).mockImplementation(code => {
        code.prepend('marked;');
      });
      const state = createState();

      const result = await createTransformHook(state).call(createPluginContext(), 'Directive code', DIRECTIVE_PATH, TRANSFORM_OPTIONS);

      expect(result).toEqual({ code: 'marked;marked;Directive code', map: expect.objectContaining({ sources: [DIRECTIVE_PATH] }) });
      expect(readFile).toHaveBeenCalledWith(DIRECTIVE_PATH, 'utf8');
      expect(injectDevSource).toHaveBeenNthCalledWith(1, expect.anything(), expect.objectContaining({ fileName: DIRECTIVE_PATH }), 'TipDirective', DIRECTIVE_PATH);
      expect(injectDevSource).toHaveBeenNthCalledWith(2, expect.anything(), expect.anything(), 'HintDirective', DIRECTIVE_PATH);
      expect(state.logError).not.toHaveBeenCalled();
    });

    it('leaves unchanged, in the dev server, a file declaring no directive, and any file in a build', async () => {
      vi.mocked(readFile).mockResolvedValue('import type { CustomDirective } from \'@xaendar/core\';');

      expect(await createTransformHook(createState()).call(createPluginContext(), 'CustomDirective', '/src/util.ts', TRANSFORM_OPTIONS)).toBeNull();
      expect(readFile).toHaveBeenCalledOnce();

      vi.mocked(readFile).mockClear();
      expect(await createTransformHook(watchState()).call(createPluginContext('client', true), 'Directive code', DIRECTIVE_PATH, TRANSFORM_OPTIONS)).toBeNull();
      expect(await createTransformHook(createState()).call(createPluginContext(), 'Directive code', '/src/tip/tip.directive.js', TRANSFORM_OPTIONS)).toBeNull();
      expect(readFile).not.toHaveBeenCalled();
      expect(injectDevSource).not.toHaveBeenCalled();
    });

    it('logs an error and leaves the file unchanged when a directive cannot be marked', async () => {
      vi.mocked(readFile).mockResolvedValue(DIRECTIVE_SOURCE);
      vi.mocked(injectDevSource).mockImplementationOnce(() => {
        throw 'no static block';
      });
      const state = createState();

      expect(await createTransformHook(state).call(createPluginContext(), 'Directive code', DIRECTIVE_PATH, TRANSFORM_OPTIONS)).toBeNull();
      expect(state.logError).toHaveBeenCalledWith('no static block', `Failed to mark the directives of ${DIRECTIVE_PATH}`);
    });

    it('marks the directives of a file declaring components, whether they are compiled or not', async () => {
      vi.mocked(readFile).mockResolvedValue(`${DIRECTIVE_SOURCE}\n@WebComponent({}) class FooComponent {}`);

      await createTransformHook(createState()).call(createPluginContext(), 'Directive WebComponent', '/src/tip/tip.ts', TRANSFORM_OPTIONS);
      expect(injectDevSource).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'TipDirective', '/src/tip/tip.ts');

      vi.mocked(injectDevSource).mockClear();
      vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(undefined);
      await createTransformHook(createState()).call(createPluginContext(), 'Directive code', COMPONENT_PATH, TRANSFORM_OPTIONS);
      expect(injectDevSource).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'TipDirective', COMPONENT_PATH);

      vi.mocked(injectDevSource).mockClear();
      vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
      await createTransformHook(createState()).call(createPluginContext(), 'Directive code', COMPONENT_PATH, TRANSFORM_OPTIONS);
      expect(vi.mocked(injectDevSource).mock.calls.map(call => call[2])).toEqual(['FooComponent', 'TipDirective', 'HintDirective']);
    });

    it('logs an error and returns null when a directive of a component file cannot be marked', async () => {
      vi.mocked(readFile).mockResolvedValue(DIRECTIVE_SOURCE);
      vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
      vi.mocked(injectDevSource).mockImplementation((_code, _source, className) => {
        if (className === 'TipDirective') {
          throw 'no static block';
        }
      });
      const state = createState();

      expect(await createTransformHook(state).call(createPluginContext(), 'Directive code', COMPONENT_PATH, TRANSFORM_OPTIONS)).toBeNull();
      expect(state.logError).toHaveBeenCalledWith('no static block', `Failed to mark the class of ${COMPONENT_PATH}`);
    });
  });

  it('checks the template at once in the watch mode of a build, with the language service of the project', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
    const state = watchState();

    await createTransformHook(state).call(createPluginContext('client', true), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(getLanguageService).toHaveBeenCalledWith(state.compilerOptions, state.projectFileNames);
    expect(state.typeCheckQueue).toBeUndefined();
  });

  it('watches and registers the files the type-check of the template depends on, the component file excluded', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
    vi.mocked(collectProjectDependencies).mockReturnValue([COMPONENT_PATH, '/src/foo/value.type.ts']);
    const state = watchState();
    const hook = createTransformHook(state);
    const ctx = createPluginContext('client', true);

    await hook.call(ctx, 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(collectProjectDependencies).toHaveBeenCalledWith(PROGRAM, '/virtual/foo.__typecheck__.ts', state.compilerOptions);
    expect(ctx.addWatchFile).toHaveBeenCalledWith('/src/foo/value.type.ts');
    expect(registerDependency).toHaveBeenCalledWith('/src/foo/value.type.ts', COMPONENT_PATH);
    expect(ctx.addWatchFile).not.toHaveBeenCalledWith(COMPONENT_PATH);
    expect(registerDependency).not.toHaveBeenCalledWith(COMPONENT_PATH, COMPONENT_PATH);
  });

  it('logs every semantic diagnostic and fails when the shim reports errors in the watch mode', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    const metadata = createMetadata();
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', metadata]]));
    vi.mocked(createShim).mockReturnValue({ path: '/virtual/foo.__typecheck__.ts', bodyLineOffset: 2 } as ReturnType<typeof createShim>);
    vi.mocked(getLanguageService).mockReturnValue({
      getSemanticDiagnostics: vi.fn().mockReturnValue(['diag-1', 'diag-2']),
      getProgram: vi.fn().mockReturnValue(PROGRAM)
    } as unknown as ReturnType<typeof getLanguageService>);
    vi.mocked(describeDiagnostic).mockReturnValueOnce('first problem').mockReturnValueOnce('second problem');
    const state = watchState();
    const hook = createTransformHook(state);

    await hook.call(createPluginContext('client', true), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);
    expect(state.failedComponents).toEqual(new Set([COMPONENT_PATH]));
    expect(state.logError).toHaveBeenCalledWith('', expect.stringContaining('first problem'));
    expect(state.logError).toHaveBeenCalledWith('', expect.stringContaining('second problem'));
  });

  it('warns about the events the elements do not declare without failing, failing on the other diagnostics only', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
    vi.mocked(getLanguageService).mockReturnValue({
      getSemanticDiagnostics: vi.fn().mockReturnValue(['event-diag']),
      getProgram: vi.fn().mockReturnValue(PROGRAM)
    } as unknown as ReturnType<typeof getLanguageService>);
    vi.mocked(describeEventCheckDiagnostic).mockReturnValueOnce('1:6 - \'bubbling\' is not an event of <div>');
    const state = watchState();
    const context = createPluginContext('client', true);

    const result = await createTransformHook(state).call(context, 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(result).not.toBeNull();
    expect(context.warn).toHaveBeenCalledWith(expect.stringContaining('\'bubbling\' is not an event of <div>'));
    expect(state.logError).not.toHaveBeenCalled();
  });

  it('fails on a symbol the template imports under the name of a member of the component', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
    vi.mocked(createShim).mockReturnValue({ path: '/virtual/foo.__typecheck__.ts', bodyLineOffset: 2 } as ReturnType<typeof createShim>);
    const languageService = { getSemanticDiagnostics: vi.fn().mockReturnValue([]), getProgram: vi.fn().mockReturnValue(PROGRAM) };
    vi.mocked(getLanguageService).mockReturnValue(languageService as unknown as ReturnType<typeof getLanguageService>);
    vi.mocked(getImportConflictDiagnostics).mockReturnValueOnce(['conflict' as never]);
    vi.mocked(describeDiagnostic).mockReturnValueOnce('conflict problem');
    const state = watchState();

    await createTransformHook(state).call(createPluginContext('client', true), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);
    expect(state.failedComponents).toEqual(new Set([COMPONENT_PATH]));
    expect(getImportConflictDiagnostics).toHaveBeenCalledWith(languageService, '/virtual/foo.__typecheck__.ts', 2);
    expect(state.logError).toHaveBeenCalledWith('', expect.stringContaining('conflict problem'));
  });

  it('installs in the module what applies the host directives its component declares, for the browser and for the server', async () => {
    const source = '@WebComponent({ hostDirectives: [Tip] })\nclass FooComponent {}';
    vi.mocked(readFile).mockResolvedValue(source);
    const klass = createSourceFile(COMPONENT_PATH, source, ScriptTarget.Latest, true).statements[0] as ClassDeclaration;
    const decorator = klass.modifiers![0];
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata({ typescriptNodes: { klass, decorator } as unknown as ComponentMetadata['typescriptNodes'] })]]));

    for (const consumer of ['client', 'server'] as const) {
      const result = await createTransformHook(createState()).call(createPluginContext(consumer), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);
      expect(result).toMatchObject({ code: expect.stringMatching(/^import \{ _enableHostDirectives \} from '@xaendar\/core';\n_enableHostDirectives\(\);\n[^]*original code$/) });
    }
  });

  it('installs what applies the host directives in the module of a component a function declares, which has no metadata', async () => {
    vi.mocked(readFile).mockResolvedValue('function define(selector) { @WebComponent({ selector, extends: \'button\', hostDirectives: [Tip] }) class A {} }');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(undefined);

    const result = await createTransformHook(createState()).call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(result).toMatchObject({ code: 'import { _enableHostDirectives } from \'@xaendar/core\';\n_enableHostDirectives();\noriginal code' });
  });

  it('processes every declared component sharing the same module imports of the file', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {} class BarComponent {}');
    const fooMetadata = createMetadata({ className: 'FooComponent' });
    const barMetadata = createMetadata({ className: 'BarComponent', selector: 'bar-el', templateUrl: './bar.xd.component.html' });
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([
      ['FooComponent', fooMetadata],
      ['BarComponent', barMetadata]
    ]));
    const state = createState();
    const hook = createTransformHook(state);

    const result = await hook.call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(injectTemplate).toHaveBeenNthCalledWith(1, expect.anything(), expect.anything(), expect.any(Map), 'FooComponent', 'template-module', CLIENT_STRATEGY.registration, undefined, undefined);
    expect(injectTemplate).toHaveBeenNthCalledWith(2, expect.anything(), expect.anything(), expect.any(Map), 'BarComponent', 'template-module', CLIENT_STRATEGY.registration, undefined, undefined);
    expect(vi.mocked(injectTemplate).mock.calls[0][2]).toBe(vi.mocked(injectTemplate).mock.calls[1][2]);
    expect(result).toEqual({ code: 'original code', map: expect.anything() });
  });

  it('reorders a decorator placed before an export before the class declaration in the final output', async () => {
    const sourceCode = 'export @Component()\nclass FooComponent {}';
    vi.mocked(readFile).mockResolvedValue(sourceCode);
    const metadata = createMetadata();
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', metadata]]));
    const state = createState();
    const hook = createTransformHook(state);

    const result = await hook.call(createPluginContext(), sourceCode, COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(result).toEqual({ code: '@Component()\nexport class FooComponent {}', map: expect.anything() });
  });

  it.each([
    ['export @A() @B class FooComponent {}', '@A() @B\nexport class FooComponent {}'],
    ['export default @Component()class FooComponent {}', '@Component()\nexport default class FooComponent {}'],
    ['export class FooComponent {}\nexport default class {}', 'export class FooComponent {}\nexport default class {}'],
    [
      'export const SAMPLE = `\nexport @Component()\nclass A {}\n`; // export @Component() class B {}\nexport class FooComponent {}',
      'export const SAMPLE = `\nexport @Component()\nclass A {}\n`; // export @Component() class B {}\nexport class FooComponent {}'
    ]
  ])('reorders only the decorators the declarations of the module place after an export: %s', async (sourceCode, expected) => {
    vi.mocked(readFile).mockResolvedValue(sourceCode);
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));

    const result = await createTransformHook(createState()).call(createPluginContext(), sourceCode, COMPONENT_PATH, TRANSFORM_OPTIONS);

    expect(result).toEqual({ code: expected, map: expect.anything() });
  });

  describe('in a build', () => {
    it.each([[true, { code: `const preload = 1;${PRELOAD_RETRY_CODE}`, map: null }], [false, null]])('makes the module of Vite preloading the files ask again for the ones that failed: %s', async (modulePreload, expected) => {
      expect(await createTransformHook({ ...createState(), isBuild: true, modulePreload }).call(createPluginContext(), 'const preload = 1;', PRELOAD_HELPER_MODULE, TRANSFORM_OPTIONS)).toEqual(expected);
    });

    it.each<[name: string, arrange: () => unknown, fileExists?: () => boolean]>([
      ['an option of the decorator is not a string literal', () => vi.mocked(findWebComponentErrors).mockReturnValue([{ message: 'The templateUrl option of FooComponent must be a string literal', span: SPAN }])],
      ['the selector is already used by another component', () => vi.mocked(claimSelectors).mockResolvedValue('selector conflict')],
      ['the template cannot be found', () => undefined, () => false],
      ['the members of the component cannot be read', () => vi.mocked(extractComponentMembers).mockImplementation(() => { throw new Error('boom'); })],
      ['injecting the template throws', () => vi.mocked(injectTemplate).mockImplementation(() => { throw new Error('inject failed'); })]
    ])('leaves the component as it is, for the buildEnd hook to fail the build, and fails at once on the server, which checks nothing there, when %s', async (_name, arrange, fileExists = () => true) => {
      vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
      vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
      arrange();
      const ctx = createPluginContext();
      const state: XaendarPluginState = { ...createState({ fileExists }), isBuild: true };
      const hook = createTransformHook(state);

      expect([null, { code: 'original code', map: expect.anything() }]).toContainEqual(await hook.call(ctx, 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS));
      expect(ctx.error).not.toHaveBeenCalled();
      expect(state.logError).toHaveBeenCalledOnce();
      expect(state.failedComponents).toEqual(new Set([COMPONENT_PATH]));

      await expect(hook.call(createPluginContext('server'), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS)).rejects.toThrow(`Failed to compile component - ${COMPONENT_PATH}`);
    });

    it('tells every error of a template and leaves the ones of type to the buildEnd hook, importing its module all the same, which reaches the components it imports', async () => {
      vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
      vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
      mockSuccessfulCompile({ errors: [new TemplateError('[TypeChecker] first\n----> <a>', SPAN, 'first'), new Error('[TypeChecker] second')] });
      const state: XaendarPluginState = { ...createState(), isBuild: true };

      expect(await createTransformHook(state).call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS)).toEqual({ code: 'original code', map: expect.anything() });
      const templatePath = resolvePosixPath(dirname(COMPONENT_PATH), './foo.xd.component.html');
      expect(vi.mocked(state.logError).mock.calls).toEqual([
        ['', `[TypeChecker] Failed to compile template - ${templatePath}\n[Ln 1, Col 1] - first`],
        ['', `[TypeChecker] Failed to compile template - ${templatePath}\n[TypeChecker] second`]
      ]);
      expect(injectTemplate).toHaveBeenCalledOnce();
      expect(state.failedComponents).toEqual(new Set([COMPONENT_PATH]));
      expect(state.failedTemplates).toEqual(new Set([templatePath]));
      expect(state.pendingTypeChecks).toEqual([expect.objectContaining({ typeCheck: { mappingTable: new Map() } })]);
    });

    it('checks the template of a component whose style cannot be found, and the other components of the file', async () => {
      vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
      vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([
        ['FooComponent', createMetadata({ templateUrl: './gone.html' })],
        ['BarComponent', createMetadata({ styleUrls: ['./gone.css', './bar.css'] })]
      ]));
      const state: XaendarPluginState = { ...createState({ fileExists: path => !path.includes('gone') }), isBuild: true };

      expect(await createTransformHook(state).call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS)).toEqual({ code: 'original code', map: expect.anything() });
      const folder = dirname(COMPONENT_PATH);
      expect(vi.mocked(state.logError).mock.calls).toEqual([
        ['', `Could not find template at ${resolvePosixPath(folder, './gone.html')}`],
        ['', `Could not find style at ${resolvePosixPath(folder, './gone.css')}`]
      ]);
      expect(createStyleModuleSpecifier).toHaveBeenCalledExactlyOnceWith('../src/foo/bar.css');
      expect(state.pendingTypeChecks).toHaveLength(1);
      expect(state.failedComponents).toEqual(new Set([COMPONENT_PATH]));
    });

    it('tells the only error of a template that cannot be read, with nothing else to check', async () => {
      vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
      vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
      vi.mocked(compile).mockRejectedValue(new Error('boom'));
      const state: XaendarPluginState = { ...createState(), isBuild: true };

      expect(await createTransformHook(state).call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS)).not.toBeNull();
      expect(state.logError).toHaveBeenCalledExactlyOnceWith(expect.any(Error), expect.stringContaining('Failed to compile template'));
      expect(state.failedTemplates?.size).toBe(1);
      expect(state.pendingTypeChecks).toBeUndefined();
    });

    it('leaves the type-check of the template to the buildEnd hook, checking nothing and watching nothing', async () => {
      vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
      vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
      mockSuccessfulCompile({ text: 'shim body' });
      const languageService = { getSemanticDiagnostics: vi.fn().mockReturnValue(['diag-1']), getProgram: vi.fn().mockReturnValue(PROGRAM) };
      vi.mocked(getLanguageService).mockReturnValue(languageService as unknown as ReturnType<typeof getLanguageService>);
      const ctx = createPluginContext();
      const state: XaendarPluginState = { ...createState(), isBuild: true };

      expect(await createTransformHook(state).call(ctx, 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS)).toEqual({ code: 'original code', map: expect.anything() });
      expect(state.pendingTypeChecks).toEqual([{
        componentPath: COMPONENT_PATH,
        templatePath: expect.stringMatching(/\.xd\.component\.html$/),
        templateSource: expect.any(String),
        shimPath: '/virtual/foo.__typecheck__.ts',
        bodyLineOffset: 0,
        typeCheck: { mappingTable: new Map(), text: 'shim body' }
      }]);
      expect(languageService.getSemanticDiagnostics).not.toHaveBeenCalled();
      expect(collectProjectDependencies).not.toHaveBeenCalled();
      expect(ctx.error).not.toHaveBeenCalled();
    });

    it('type-checks the template at once in the watch mode, which watches the files it reads, failing on its errors', async () => {
      vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
      vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
      vi.mocked(getLanguageService).mockReturnValue({
        getSemanticDiagnostics: vi.fn().mockReturnValue(['diag-1']),
        getProgram: vi.fn().mockReturnValue(PROGRAM)
      } as unknown as ReturnType<typeof getLanguageService>);
      vi.mocked(collectProjectDependencies).mockReturnValue(['/src/foo/value.type.ts']);
      const ctx = createPluginContext('client', true);
      const state: XaendarPluginState = { ...createState(), isBuild: true };

      await createTransformHook(state).call(ctx, 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);
      expect(state.failedComponents).toEqual(new Set([COMPONENT_PATH]));
      expect(state.failedTemplates).toBeUndefined();
      expect(state.pendingTypeChecks).toBeUndefined();
      expect(ctx.addWatchFile).toHaveBeenCalledWith('/src/foo/value.type.ts');
    });

    it.each([[true, '@Component({ })\nclass FooComponent {}'], [false, '@Component({ templateUrl: "./foo.html" })\nclass FooComponent {}']])('removes the paths of the files of the component from the code: %s', async (isBuild, expected) => {
      const sourceCode = '@Component({ templateUrl: "./foo.html" })\nclass FooComponent {}';
      vi.mocked(readFile).mockResolvedValue(sourceCode);
      vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));

      const result = await createTransformHook({ ...createState(), isBuild }).call(createPluginContext(), sourceCode, COMPONENT_PATH, TRANSFORM_OPTIONS);

      expect(result).toEqual({ code: expected, map: expect.anything() });
    });

    it.each([[true, '../src/foo/foo.xd.component.html', '../src/foo/foo.css'], [false, '/src/foo/foo.xd.component.html', '/src/foo/foo.css']])('names the modules by the paths of their files from the root, which the comments of the bundler hold, and by the absolute ones in the dev server: %s', async (isBuild, templatePath, stylePath) => {
      vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
      vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata({ styleUrls: ['./foo.css'] })]]));

      await createTransformHook({ ...createState(), isBuild }).call(createPluginContext(), 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS);

      expect(createTemplateModuleSpecifier).toHaveBeenCalledExactlyOnceWith(templatePath, ['count'], ['name']);
      expect(createStyleModuleSpecifier).toHaveBeenCalledExactlyOnceWith(stylePath);
    });

    it('does not fail when the component compiles', async () => {
      vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
      vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
      const ctx = createPluginContext();
      const hook = createTransformHook({ ...createState(), isBuild: true });

      expect(await hook.call(ctx, 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS)).toEqual({ code: 'original code', map: expect.anything() });
      expect(ctx.error).not.toHaveBeenCalled();
    });
  });

  it('does not fail outside a build, where the errors are only reported', async () => {
    vi.mocked(readFile).mockResolvedValue('class FooComponent {}');
    vi.mocked(extractComponentsMetadataFromSourceFile).mockResolvedValue(new Map([['FooComponent', createMetadata()]]));
    vi.mocked(compile).mockRejectedValue(new Error('boom'));
    const ctx = createPluginContext();

    expect(await createTransformHook(createState()).call(ctx, 'original code', COMPONENT_PATH, TRANSFORM_OPTIONS)).toBeNull();
    expect(ctx.error).not.toHaveBeenCalled();
  });
});
