import { resolveConfig } from 'vite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NodeCompilerHost } from '../../models/node-compiler-host/node-compiler-host.model';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { resolvePosixPath } from '../../utils/path/path.utils';

vi.mock('@xaendar/compiler', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@xaendar/compiler')>();
  return {
    ...actual,
    compile: vi.fn()
  };
});

vi.mock('@xaendar/ssr-compiler', () => ({
  compileServer: vi.fn(),
  getServerDependencies: vi.fn()
}));

vi.mock('../../registry/metadata-registry/metadata-registry', () => ({
  getMetadata: vi.fn(),
  registerMetadata: vi.fn()
}));

vi.mock('../plugin-utils/plugin.utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../plugin-utils/plugin.utils')>();
  return {
    ...actual,
    getImportOrExtract: vi.fn(),
    getMetadataOrExtract: vi.fn()
  };
});

import { compile, createRegistry, getElementShadowingMembers, getWebComponentDeclarations, type CompileOptions, type LoadedCompilerExtensions } from '@xaendar/compiler';
import { fakeExtension } from '@xaendar/compiler/testing';
import { compileServer, getServerDependencies } from '@xaendar/ssr-compiler';
import type { PluginContext } from 'rolldown';
import { createSourceFile, ScriptTarget } from 'typescript';
import { CLIENT_STRATEGY, SERVER_STRATEGY } from '../../costants/plugin-strategies';
import { clearDependencyRegistry, findComponentPathsForDependency } from '../../registry/dependency-registry/dependency-registry';
import { registerMetadata } from '../../registry/metadata-registry/metadata-registry';
import { clearStyleRegistry, findFailedStyleModules } from '../../registry/style-registry/style-registry';
import { clearTemplateRegistry, findFailedTemplateModules } from '../../registry/template-registry/template-registry';
import { createStyleModuleSpecifier, createTemplateModuleSpecifier, getImportOrExtract, getMetadataOrExtract } from '../plugin-utils/plugin.utils';
import { generateDevtoolsModule } from '../../utils/devtools/devtools.utils';
import { createLoadHook } from './load';

/**
 * `compile` as the load hook calls it: the overload compiling the render function only.
 */
const compileRender: (input: string, options: Omit<CompileOptions, 'baseDir'>) => Promise<string> = compile;

const TEMPLATE_PATH = '/src/foo/foo.xd.component.html';
const TEMPLATE_MODULE_ID = `\0${createTemplateModuleSpecifier(TEMPLATE_PATH, ['items', 'count'])}`;
const STYLE_PATH = '/src/foo/foo.css';
const STYLE_MODULE_ID = `\0${createStyleModuleSpecifier(STYLE_PATH)}`;

function createState(files: Record<string, string>): XaendarPluginState {
  return {
    host: {
      fileExists: vi.fn((path: string) => path in files),
      readFile: vi.fn((path: string) => files[path])
    } as unknown as NodeCompilerHost,
    compilerOptions: {},
    projectFileNames: [],
    customElements: [],
    strictEvents: true,
    security: {},
    styles: [],
    minifyStyles: false,
    isBuild: false,
    moduleFiles: new Set([TEMPLATE_PATH, STYLE_PATH, '/src/foo/foo.unknown']),
    root: '/project',
    staticReport: false,
    logInfo: vi.fn(),
    setLogger: vi.fn(),
    logError: vi.fn(),
    strategies: { client: CLIENT_STRATEGY, server: SERVER_STRATEGY }
  };
}

/**
 * The configuration of Vite the stylesheets are compiled with.
 */
const CONFIG = await resolveConfig({ configFile: false, logLevel: 'silent' }, 'build');

/**
 * Builds the context of the hook for an environment of the browser, or of the server.
 */
function createPluginContext(consumer: 'client' | 'server' = 'client'): PluginContext {
  return {
    addWatchFile: vi.fn(),
    error: vi.fn((message: string) => {
      throw new Error(message);
    }),
    warn: vi.fn(),
    environment: { name: consumer === 'client' ? 'client' : 'ssr', config: { consumer }, getTopLevelConfig: () => CONFIG }
  } as unknown as PluginContext;
}

async function load(state: XaendarPluginState, ctx: PluginContext, id: string) {
  return await createLoadHook(state).call(ctx, id, { rawId: id, attributes: {} });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(compileRender).mockResolvedValue('function render() {}');
  vi.mocked(getServerDependencies).mockImplementation(async (_input, dependencyPaths) => dependencyPaths);
  // Unless a test says otherwise, every import is a symbol of the file its path leads to
  vi.mocked(getImportOrExtract).mockImplementation(async (_imported, _local, baseDir, path) => ({ type: 'symbol', modulePath: resolvePosixPath(baseDir, path), reactive: false }));
});

describe('createLoadHook()', () => {
  it('reads in the dev server only the templates and the stylesheets of the components it transformed, whatever the id asks', async () => {
    const secret = '/project/.env';
    const state = createState({ [secret]: 'KEY=secret' });
    const ids = [`\0${createTemplateModuleSpecifier(secret, [])}`, `\0${createStyleModuleSpecifier(secret)}`];

    for (const id of ids) {
      await expect(load(state, createPluginContext(), id)).rejects.toThrow('/project/.env is neither the template nor a stylesheet of a component of the project');
    }

    // Before any component is transformed too
    await expect(load({ ...state, moduleFiles: undefined }, createPluginContext(), TEMPLATE_MODULE_ID)).rejects.toThrow('the development server does not read it');
    expect(state.host.readFile).not.toHaveBeenCalled();
    // A build reads what its own modules import alone
    await expect(load({ ...state, isBuild: true, moduleFiles: undefined }, createPluginContext(), ids[0])).resolves.toBeDefined();
  });

  it('writes the modules of the locales of an application holding them all', async () => {
    const state = createState({});
    expect(await load(state, createPluginContext(), '\0virtual:xaendar-i18n')).toBeNull();

    state.i18nRuntime = { sourceLocale: 'en', catalogs: new Map([['it', '{"a":"b"}']]) } as unknown as XaendarPluginState['i18nRuntime'];
    expect(await load(state, createPluginContext(), '\0virtual:xaendar-i18n/messages-it')).toEqual({ code: 'export default JSON.parse("{\\"a\\":\\"b\\"}");\n', map: { mappings: '' }, moduleType: 'js' });
    expect(await load(state, createPluginContext(), '/src/other.ts')).toBeNull();
  });

  it('writes the module starting the devtools, with the injectors of a project using them', async () => {
    const createContext = (resolved: object | null): PluginContext => ({ ...createPluginContext(), resolve: vi.fn(async () => resolved), environment: { config: { base: '/', root: '/project/src' } } }) as unknown as PluginContext;
    const withDi = createContext({ id: '/di.js' });

    expect(await load(createState({}), withDi, '\0virtual:xaendar-devtools')).toEqual({ code: generateDevtoolsModule('/', true), map: { mappings: '' }, moduleType: 'js' });
    expect(withDi.resolve).toHaveBeenCalledWith('@xaendar/di/devtools', expect.stringContaining('index.html'));
    expect(await load(createState({}), createContext(null), '\0virtual:xaendar-devtools')).toMatchObject({ code: generateDevtoolsModule('/', false) });
  });

  it('reads from the root of Vite the files whose path the ids of a build start there', async () => {
    const state = { ...createState({ '/project/foo.html': '<p>a</p>', '/lib/foo.css': 'a { color: red }' }), isBuild: true };

    await load(state, createPluginContext(), `\0${createTemplateModuleSpecifier('foo.html', [])}`);
    await load(state, createPluginContext(), `\0${createStyleModuleSpecifier('../lib/foo.css')}`);
    expect(vi.mocked(state.host.readFile).mock.calls).toEqual([['/project/foo.html'], ['/lib/foo.css']]);
  });

  it('ignores ids of other modules', async () => {
    const ctx = createPluginContext();

    expect(await load(createState({}), ctx, '/src/foo/foo.xd.component.ts')).toBeNull();
    expect(compile).not.toHaveBeenCalled();
  });

  it('compiles the template with the signals encoded in the id into a javascript module', async () => {
    const ctx = createPluginContext();

    const result = await load(createState({ [TEMPLATE_PATH]: 'template source' }), ctx, TEMPLATE_MODULE_ID);

    // The symbols the template imports are resolved against its directory
    expect(compile).toHaveBeenCalledWith('template source', { signals: ['count', 'items'], templateDir: '/src/foo', shadowingMembers: [...getElementShadowingMembers()], customElements: [], onWarning: expect.any(Function), cache: { getOrInsert: expect.any(Function), getImport: expect.any(Function), set: registerMetadata } });
    expect(result).toEqual({ code: expect.stringContaining('function render() {}\n\nexport { render };'), map: { mappings: '' }, moduleType: 'js' });
    expect(ctx.addWatchFile).toHaveBeenCalledWith(TEMPLATE_PATH);
  });

  it('leaves out of the compilation a template with errors, importing what it imports all the same', async () => {
    const ctx = createPluginContext();
    const state = { ...createState({ [TEMPLATE_PATH]: '@import { Bar, Missing } from \'./bar\';\n@import { Missing } from \'./missing\';\n<p>', '/src/foo/bar': '' }), isBuild: true, failedTemplates: new Set([TEMPLATE_PATH]) };

    const result = await load(state, ctx, TEMPLATE_MODULE_ID) as { code: string };

    expect(result.code).toContain('import "/src/foo/bar";');
    expect(result.code).not.toContain('missing');
    expect(result.code).toContain('function render() { }\n\nexport { render };');
    expect(compile).not.toHaveBeenCalled();
    expect(ctx.error).not.toHaveBeenCalled();
  });

  it('tells the error only writing the code of a template finds, for the buildEnd hook to fail the build, and fails at once on the server', async () => {
    vi.mocked(compile).mockRejectedValue(new Error('boom'));
    vi.mocked(compileServer).mockRejectedValue(new Error('boom'));
    const ctx = createPluginContext();
    const state = { ...createState({ [TEMPLATE_PATH]: '@import { Bar } from \'./bar\';\n<p></p>', '/src/foo/bar': '' }), isBuild: true };

    await expect(load(state, createPluginContext('server'), TEMPLATE_MODULE_ID)).rejects.toThrow('boom');
    expect(state).not.toHaveProperty('failedComponents');

    const result = await load(state, ctx, TEMPLATE_MODULE_ID) as { code: string };
    expect(result.code).toContain('import "/src/foo/bar";');
    expect(result.code).toContain('function render() { }');
    expect(state).toMatchObject({ failedComponents: new Set([TEMPLATE_PATH]), failedTemplates: new Set([TEMPLATE_PATH]) });
    expect(state.logError).toHaveBeenCalledExactlyOnceWith('', `Failed to compile template - ${TEMPLATE_PATH}\nError: boom`);
    expect(ctx.error).not.toHaveBeenCalled();
  });

  it('compiles the template with the registry of the compiler extensions of the project, on the browser and on the server', async () => {
    const registry = createRegistry([fakeExtension]);
    const state = { ...createState({ [TEMPLATE_PATH]: '@shout (name()) { <b>x</b> } @other { y }' }), extensions: { extensions: [fakeExtension], registry, fingerprint: 'x', sources: [], unlisted: [] } as LoadedCompilerExtensions };
    vi.mocked(compileServer).mockResolvedValue('function render(out) {}');

    await load(state, createPluginContext(), TEMPLATE_MODULE_ID);
    await load(state, createPluginContext('server'), TEMPLATE_MODULE_ID);

    expect(compile).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ extensions: registry }));
    expect(compileServer).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ extensions: registry }));
  });

  it('gives the options of the compiler extensions to the browser and the server, the warnings of the extensions only from the browser, with the template and the place', async () => {
    const extensionOptions = { '@acme/ext': { locale: 'it' } };
    const state = { ...createState({ [TEMPLATE_PATH]: 'a\nb' }), extensionOptions };
    vi.mocked(compileServer).mockResolvedValue('function render(out) {}');
    const client = createPluginContext();

    await load(state, client, TEMPLATE_MODULE_ID);
    await load(state, createPluginContext('server'), TEMPLATE_MODULE_ID);
    const onWarning = vi.mocked(compile).mock.lastCall![1]!.onWarning!;
    onWarning({ message: 'Careful', span: { start: 2, end: 3 } });

    expect(compile).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({ extensionOptions }));
    expect(compileServer).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({ extensionOptions, onWarning: undefined }));
    expect(client.warn).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^\/src\/foo\/foo\.xd\.component\.html\n\[Ln 2, Col 1\] - Careful/));
  });

  it('extracts the metadata of the imported components with the project compiler options', async () => {
    const state = { ...createState({ [TEMPLATE_PATH]: 'template source' }), compilerOptions: { baseUrl: '/src' } };

    await load(state, createPluginContext(), TEMPLATE_MODULE_ID);
    await vi.mocked(compile).mock.calls[0][1].cache?.getOrInsert('Foo', '/src/foo.ts');
    await vi.mocked(compile).mock.calls[0][1].cache?.getImport('format', 'fmt', '/src/foo', './format');

    expect(getMetadataOrExtract).toHaveBeenCalledWith('Foo', '/src/foo.ts', state.compilerOptions);
    expect(getImportOrExtract).toHaveBeenCalledWith('format', 'fmt', '/src/foo', './format', state.compilerOptions, undefined);
  });

  it('compiles a template of a library of the workspace with the custom elements of the library', async () => {
    const library = { name: '@acme/ui', root: '/src', entry: '/src/public-api.ts', ssr: true, customElements: ['sl-*'] };

    await load({ ...createState({ [TEMPLATE_PATH]: 'template source' }), customElements: ['other-*'], security: { urls: 'remove' }, libraries: [library] }, createPluginContext(), TEMPLATE_MODULE_ID);

    // The code carries no security: the runtime applies the one of the project
    expect(compile).toHaveBeenCalledWith('template source', expect.objectContaining({ customElements: ['sl-*'] }));
    expect(vi.mocked(compile).mock.calls[0][1]).not.toHaveProperty('security');
  });

  it('warns about a tag of no element the custom elements of the project do not list', async () => {
    const context = createPluginContext();

    await load({ ...createState({ [TEMPLATE_PATH]: '<usercard /><gauge />' }), customElements: ['gauge'] }, context, TEMPLATE_MODULE_ID);

    expect(context.warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('<usercard> is no element'));
  });

  it('renders on the server the components of a library not rendering there as the ones rendering only in the browser', async () => {
    const library = { name: '@acme/ui', root: '/ws/libraries/ui', entry: '/ws/libraries/ui/src/public-api.ts', ssr: false, customElements: [] };
    const card = { type: 'component', modulePath: '/ws/libraries/ui/src/card.xd.component.ts' };
    vi.mocked(getImportOrExtract).mockResolvedValue(card as never);

    await load({ ...createState({ [TEMPLATE_PATH]: 'template source' }), libraries: [library] }, createPluginContext(), TEMPLATE_MODULE_ID);

    expect(await vi.mocked(compile).mock.calls[0][1].cache?.getImport('Card', 'Card', '/src/foo', '@acme/ui')).toEqual({ ...card, clientOnly: {} });
  });

  it('tells the dev server the files each module is read from, before it reads them, and a build nothing', async () => {
    const existing = resolvePosixPath('/src/foo', './existing.xd.component.ts');
    const state = createState({ [TEMPLATE_PATH]: "@import { A } from './existing.xd.component.ts'\n<a-b></a-b>", [existing]: '', [STYLE_PATH]: 'p { color: red }' });
    vi.mocked(state.host.readFile).mockImplementationOnce(() => {
      expect(state.modulesByFile).toEqual(new Map([[TEMPLATE_PATH, new Set([TEMPLATE_MODULE_ID])]]));
      return "@import { A } from './existing.xd.component.ts'\n<a-b></a-b>";
    });
    const styleId = `\0${createStyleModuleSpecifier(STYLE_PATH)}`;
    const build = { ...state, isBuild: true };

    await load(state, createPluginContext(), TEMPLATE_MODULE_ID);
    await load(state, createPluginContext(), styleId);
    await load(build, createPluginContext(), TEMPLATE_MODULE_ID);

    expect(state.modulesByFile).toEqual(new Map([[TEMPLATE_PATH, new Set([TEMPLATE_MODULE_ID])], [existing, new Set([TEMPLATE_MODULE_ID])], [STYLE_PATH, new Set([styleId])]]));
    expect(build.modulesByFile).toBeUndefined();
  });

  it('watches in the dev server only the stylesheets among the files a style is built from, telling it the sources a PostCSS plugin scans apart', async () => {
    const partial = '/project/src/partial.css';
    const inside = '/project/src/main.ts';
    const outside = '/shared/notes.html';
    const scan = { postcssPlugin: 'scan', Once: (_root: unknown, { result }: { result: { messages: object[] } }) => void result.messages.push(...[partial, inside, outside].map(file => ({ type: 'dependency', plugin: 'scan', file }))) };
    const config = await resolveConfig({ configFile: false, logLevel: 'silent', css: { postcss: { plugins: [scan] } } }, 'build');
    const styleId = `\0${createStyleModuleSpecifier(STYLE_PATH)}`;
    const add = vi.fn();
    const state = { ...createState({ [STYLE_PATH]: 'p { color: red }', [partial]: '', [inside]: '', [outside]: '' }), server: { watcher: { add } } } as unknown as XaendarPluginState;
    const createContext = (): PluginContext => {
      const ctx = createPluginContext();
      ctx.environment.getTopLevelConfig = () => config;
      return ctx;
    };
    const dev = createContext();
    const build = createContext();

    await load(state, dev, styleId);
    await load({ ...state, isBuild: true }, build, styleId);

    expect(new Set(vi.mocked(dev.addWatchFile).mock.calls.flat())).toEqual(new Set([STYLE_PATH, partial]));
    expect(add).toHaveBeenCalledExactlyOnceWith(outside);
    expect(state.modulesByFile).toEqual(new Map([STYLE_PATH, partial, inside, outside].map(path => [path, new Set([styleId])])));
    expect(new Set(vi.mocked(build.addWatchFile).mock.calls.flat())).toEqual(new Set([STYLE_PATH, partial, inside, outside]));
  });

  it('watches the imported components that exist on disk', async () => {
    const existing = resolvePosixPath('/src/foo', './existing.xd.component.ts');
    const template = '@import { A } from \'./existing.xd.component.ts\'\n@import { B } from \'./missing.xd.component.ts\'\n<a-b></a-b>';
    const ctx = createPluginContext();

    await load(createState({ [TEMPLATE_PATH]: template, [existing]: '' }), ctx, TEMPLATE_MODULE_ID);

    expect(ctx.addWatchFile).toHaveBeenCalledWith(existing);
    expect(ctx.addWatchFile).not.toHaveBeenCalledWith(resolvePosixPath('/src/foo', './missing.xd.component.ts'));
  });

  it('does not watch the file of a missing base class, which the dev server refuses, but tells which module waits for it', async () => {
    const kid = '/src/foo/kid.xd.component.ts';
    const sourceFile = createSourceFile(kid, 'import { Base } from \'./missing-base\';\nexport class Kid extends Base {}', ScriptTarget.Latest, true);
    vi.mocked(getImportOrExtract).mockResolvedValue({ type: 'component', modulePath: kid, typescriptNodes: { klass: sourceFile.statements[1] } } as never);
    const state = createState({ [TEMPLATE_PATH]: '@import { Kid } from \'./kid.xd.component.ts\'\n<x-kid></x-kid>', [kid]: '' });
    const ctx = createPluginContext();

    try {
      await load(state, ctx, TEMPLATE_MODULE_ID);

      expect(ctx.addWatchFile).toHaveBeenCalledWith(kid);
      expect(ctx.addWatchFile).not.toHaveBeenCalledWith('/src/foo/missing-base.ts');
      expect(state.modulesByFile!.get('/src/foo/missing-base.ts')).toEqual(new Set([TEMPLATE_MODULE_ID]));
      expect(findComponentPathsForDependency('/src/foo/missing-base.ts')).toEqual(new Set([kid]));
    } finally {
      clearDependencyRegistry();
    }
  });

  it('imports, once and first, the existing modules the template imports, leaving out the declaration files', async () => {
    const existing = resolvePosixPath('/src/foo', './existing.xd.component.ts');
    const declaration = resolvePosixPath('/src/foo', './types.d.ts');
    const template = [
      '@import { A } from \'./existing.xd.component.ts\'',
      '@import { C } from \'./existing.xd.component.ts\'',
      '@import { B } from \'./missing.xd.component.ts\'',
      '@import { D } from \'./types.d.ts\'',
      '<a-b></a-b>'
    ].join('\n');

    const result = await load(createState({ [TEMPLATE_PATH]: template, [existing]: '', [declaration]: '' }), createPluginContext(), TEMPLATE_MODULE_ID);

    expect((result as { code: string }).code.startsWith(`import ${JSON.stringify(existing)};\nimport { _if,`)).toBe(true);
    expect((result as { code: string }).code).not.toContain('missing');
    expect((result as { code: string }).code).not.toContain('types.d.ts');
  });

  it('imports, and watches, the file declaring a component or a directive imported through a barrel, not the barrel', async () => {
    const barrel = resolvePosixPath('/src/foo', './ui/index.ts');
    const card = '/src/foo/ui/card/card.xd.component.ts';
    const tip = '/src/foo/ui/tip/tip.directive.ts';
    const template = '@import { Card, Tip } from \'./ui/index.ts\'\n@import lazy { Panel } from \'./ui/index.ts\'\n<x-card></x-card>';
    vi.mocked(getImportOrExtract).mockImplementation(async imported => ({
      Card: { type: 'component', modulePath: card },
      Tip: { type: 'directive', modulePath: tip },
      Panel: { type: 'directive', modulePath: '/src/foo/ui/panel/panel.directive.ts' }
    } as never)[imported]);
    const ctx = createPluginContext();

    const result = await load(createState({ [TEMPLATE_PATH]: template, [barrel]: '', [card]: '', [tip]: '', '/src/foo/ui/panel/panel.directive.ts': '' }), ctx, TEMPLATE_MODULE_ID);

    expect((result as { code: string }).code.startsWith(`import ${JSON.stringify(card)};\nimport ${JSON.stringify(tip)};\nimport { _if,`)).toBe(true);
    expect((result as { code: string }).code).not.toContain('index.ts');
    expect((result as { code: string }).code).not.toContain('panel');
    expect(ctx.addWatchFile).toHaveBeenCalledWith(card);
    expect(ctx.addWatchFile).toHaveBeenCalledWith(tip);
    expect(ctx.addWatchFile).toHaveBeenCalledWith('/src/foo/ui/panel/panel.directive.ts');
    expect(ctx.addWatchFile).toHaveBeenCalledWith(barrel);
  });

  it('imports no module of a package, whose declarations have no code', async () => {
    const template = '@import { formatPrice } from \'@acme/format\'\n<p></p>';
    vi.mocked(getImportOrExtract).mockResolvedValue({ type: 'symbol', modulePath: '/node_modules/@acme/format/index.js', importPath: '@acme/format', reactive: false });

    const result = await load(createState({ [TEMPLATE_PATH]: template, '/node_modules/@acme/format/index.js': '' }), createPluginContext(), TEMPLATE_MODULE_ID);

    expect((result as { code: string }).code.startsWith('import { _if,')).toBe(true);
  });

  it('raises an error when an import of the template cannot be resolved, watching the modules its paths lead to', async () => {
    const existing = resolvePosixPath('/src/foo', './existing.xd.component.ts');
    vi.mocked(getImportOrExtract).mockRejectedValue('boom');
    const ctx = createPluginContext();

    await expect(load(createState({ [TEMPLATE_PATH]: '@import { A } from \'./existing.xd.component.ts\'', [existing]: '' }), ctx, TEMPLATE_MODULE_ID)).rejects.toThrow(`Failed to compile template - ${TEMPLATE_PATH}\nboom`);
    expect(ctx.addWatchFile).toHaveBeenCalledWith(existing);
    expect(compile).not.toHaveBeenCalled();
  });

  it('does not import the modules of an @import lazy, still watching them', async () => {
    const lazy = resolvePosixPath('/src/foo', './lazy.xd.component.ts');
    const template = '@import lazy { A } from \'./lazy.xd.component.ts\'\n<a-b></a-b>';
    const ctx = createPluginContext();

    const result = await load(createState({ [TEMPLATE_PATH]: template, [lazy]: '' }), ctx, TEMPLATE_MODULE_ID);

    expect((result as { code: string }).code).not.toContain('lazy.xd.component');
    expect(ctx.addWatchFile).toHaveBeenCalledWith(lazy);
  });

  it('installs what waits for the trigger of the hydration in the browser module of a template importing lazily a component declaring one', async () => {
    const lazy = resolvePosixPath('/src/foo', './lazy.xd.component.ts');
    const source = createSourceFile(lazy, '@WebComponent({ ssr: { hydrate: \'interaction\' } })\nclass A {}', ScriptTarget.Latest, true);
    vi.mocked(getImportOrExtract).mockResolvedValue({ type: 'component', modulePath: lazy, typescriptNodes: getWebComponentDeclarations(source)[0] } as never);
    vi.mocked(compileServer).mockResolvedValue('function render(out) {}');
    const files = (statement: string) => ({ [TEMPLATE_PATH]: `${statement} { A } from './lazy.xd.component.ts'\n<a-b></a-b>`, [lazy]: '' });
    const codeOf = async (statement: string, consumer?: 'server') => (await load(createState(files(statement)), createPluginContext(consumer), TEMPLATE_MODULE_ID) as { code: string }).code;

    expect((await codeOf('@import lazy')).startsWith('import { _enableHydrateTriggers } from \'@xaendar/core\';\n_enableHydrateTriggers();\nimport { _if,')).toBe(true);
    expect(await codeOf('@import')).not.toContain('_enableHydrateTriggers');
    expect(await codeOf('@import lazy', 'server')).not.toContain('_enableHydrateTriggers');
  });

  it('compiles the template with the strategy of the server in an environment of the server, importing the modules the template imports first', async () => {
    const existing = resolvePosixPath('/src/foo', './existing.xd.component.ts');
    const template = '@import { A } from \'./existing.xd.component.ts\'\n<a-b></a-b>';
    vi.mocked(compileServer).mockResolvedValue('function render(out) {}');

    const result = await load(createState({ [TEMPLATE_PATH]: template, [existing]: '' }), createPluginContext('server'), TEMPLATE_MODULE_ID);

    expect(compileServer).toHaveBeenCalledWith(template, { signals: ['count', 'items'], templateDir: '/src/foo', shadowingMembers: [...getElementShadowingMembers()], customElements: [], cache: expect.any(Object) });
    expect(compile).not.toHaveBeenCalled();
    expect(result).toEqual({ code: `import ${JSON.stringify(existing)};\nfunction render(out) {}\n\nexport { render };\n`, map: { mappings: '' }, moduleType: 'js' });
  });

  it('imports on the server only the modules its strategy keeps', async () => {
    const existing = resolvePosixPath('/src/foo', './existing.xd.component.ts');
    const template = '@import { A } from \'./existing.xd.component.ts\'\n@client { <a-b></a-b> }';
    vi.mocked(compileServer).mockResolvedValue('function render(out) {}');
    vi.mocked(getServerDependencies).mockResolvedValue([]);

    const result = await load(createState({ [TEMPLATE_PATH]: template, [existing]: '' }), createPluginContext('server'), TEMPLATE_MODULE_ID);

    expect(getServerDependencies).toHaveBeenCalledWith(template, [existing], { templateDir: '/src/foo', cache: expect.any(Object) });
    expect(result).toEqual({ code: 'function render(out) {}\n\nexport { render };\n', map: { mappings: '' }, moduleType: 'js' });
  });

  it('raises an error when the modules the server imports cannot be resolved', async () => {
    vi.mocked(compileServer).mockResolvedValue('function render(out) {}');
    vi.mocked(getServerDependencies).mockRejectedValue('boom');

    await expect(load(createState({ [TEMPLATE_PATH]: 'template source' }), createPluginContext('server'), TEMPLATE_MODULE_ID)).rejects.toThrow(`Failed to compile template - ${TEMPLATE_PATH}\nboom`);
  });

  it('tells the server which components a static template renders hydrate by themselves', async () => {
    const islands = new Set(['x-counter']);
    const state = { ...createState({ [TEMPLATE_PATH]: 'template source' }), staticComponents: { islands: new Map([[TEMPLATE_PATH, islands]]) } } as unknown as XaendarPluginState;
    vi.mocked(compileServer).mockResolvedValue('function render(out) {}');

    await load(state, createPluginContext('server'), TEMPLATE_MODULE_ID);

    expect(compileServer).toHaveBeenCalledWith('template source', expect.objectContaining({ islands }));
  });

  it('says nothing about the globals of the browser in a project without the rendering on the server', async () => {
    const ctx = createPluginContext();

    await load(createState({ [TEMPLATE_PATH]: '{ document.title }' }), ctx, TEMPLATE_MODULE_ID);

    expect(ctx.warn).not.toHaveBeenCalled();
  });

  it('warns about the globals of the browser from the server only, in a project with the rendering on the server', async () => {
    const state = { ...createState({ [TEMPLATE_PATH]: '{ document.title } @client { a }' }), ssr: { entry: '/src/entry-server.ts' } };
    vi.mocked(compileServer).mockResolvedValue('function render(out) {}');
    const client = createPluginContext();
    const server = createPluginContext('server');

    await load(state, client, TEMPLATE_MODULE_ID);
    await load(state, server, TEMPLATE_MODULE_ID);

    expect(client.warn).not.toHaveBeenCalled();
    expect(server.warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('\'document\' exists only in the browser'));
  });

  it('warns about the names of exportparts the component does not expose from the browser only', async () => {
    const tabs = { type: 'component', className: 'Tabs', selector: 'x-tabs', modulePath: '/ui/tabs.d.ts', library: { name: '@acme/ui' }, parts: { names: ['tab'] }, properties: new Map(), events: new Map() };
    vi.mocked(getImportOrExtract).mockResolvedValue(tabs as never);
    vi.mocked(compileServer).mockResolvedValue('function render(out) {}');
    const state = { ...createState({ [TEMPLATE_PATH]: '@import { Tabs } from \'@acme/ui\';\n<x-tabs exportparts="tab, nope"></x-tabs>' }), ssr: { entry: '/src/entry-server.ts' } };
    const client = createPluginContext();
    const server = createPluginContext('server');

    await load(state, client, TEMPLATE_MODULE_ID);
    await load(state, server, TEMPLATE_MODULE_ID);

    expect(client.warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('\'nope\' is not a part of <x-tabs>, which exposes tab'));
    expect(server.warn).not.toHaveBeenCalled();
  });

  it('exports the text of the stylesheet with the strategy of the server in an environment of the server', async () => {
    const result = await load(createState({ [STYLE_PATH]: '.a { color: red; }' }), createPluginContext('server'), STYLE_MODULE_ID);

    expect(result).toEqual({ code: 'export const css = ".a { color: red; }";\n', map: { mappings: '' }, moduleType: 'js' });
  });

  it('compiles the modules the specs of the browser import for the server with the strategy of the server, in the environment of the browser', async () => {
    const existing = resolvePosixPath('/src/foo', './existing.xd.component.ts');
    const template = '@import { A } from \'./existing.xd.component.ts\'\n<a-b></a-b>';
    vi.mocked(compileServer).mockResolvedValue('function render(out) {}');
    const state = createState({ [TEMPLATE_PATH]: template, [existing]: '', [STYLE_PATH]: '.a { color: red; }' });
    const ctx = createPluginContext();

    const templateModule = await load(state, ctx, `\0${createTemplateModuleSpecifier(TEMPLATE_PATH, ['items', 'count'], [], true)}`);
    const styleModule = await load(state, ctx, `\0${createStyleModuleSpecifier(STYLE_PATH, true)}`);

    expect(compileServer).toHaveBeenCalledWith(template, { signals: ['count', 'items'], templateDir: '/src/foo', shadowingMembers: [...getElementShadowingMembers()], customElements: [], cache: expect.any(Object) });
    expect(compile).not.toHaveBeenCalled();
    expect(templateModule).toEqual({ code: `import ${JSON.stringify(existing)};\nfunction render(out) {}\n\nexport { render };\n`, map: { mappings: '' }, moduleType: 'js' });
    expect(styleModule).toEqual({ code: 'export const css = ".a { color: red; }";\n', map: { mappings: '' }, moduleType: 'js' });
  });

  it('raises an error when the template cannot be read', async () => {
    const ctx = createPluginContext();

    await expect(load(createState({}), ctx, TEMPLATE_MODULE_ID)).rejects.toThrow(`Could not find template at ${TEMPLATE_PATH}`);
    expect(compile).not.toHaveBeenCalled();
  });

  it('raises an error when the template compilation fails', async () => {
    vi.mocked(compile).mockRejectedValue('boom');
    const ctx = createPluginContext();

    await expect(load(createState({ [TEMPLATE_PATH]: 'template source' }), ctx, TEMPLATE_MODULE_ID)).rejects.toThrow(`Failed to compile template - ${TEMPLATE_PATH}\nboom`);
  });

  it('writes as escapes the control characters of a translation an error or a warning quotes, which the terminal would run', async () => {
    const ctx = createPluginContext();
    vi.mocked(compile).mockImplementationOnce(async (_source, options) => {
      options!.onWarning!({ message: 'Ciao \u001b]0;x\u0007', span: { start: 0, end: 1 } });
      throw 'Ciao \u009b31m';
    });

    await expect(load(createState({ [TEMPLATE_PATH]: 'template source' }), ctx, TEMPLATE_MODULE_ID)).rejects.toThrow(`Failed to compile template - ${TEMPLATE_PATH}\nCiao \\u009b31m`);
    expect(ctx.warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('Ciao \\u001b]0;x\\u0007'));
  });

  it('registers a template module failing to load in its environment, until it loads', async () => {
    try {
      await expect(load(createState({}), createPluginContext(), TEMPLATE_MODULE_ID)).rejects.toThrow('Could not find template');
      expect(findFailedTemplateModules(() => true)).toEqual(new Map([[TEMPLATE_MODULE_ID, TEMPLATE_PATH]]));

      await load(createState({ [TEMPLATE_PATH]: 'template source' }), createPluginContext(), TEMPLATE_MODULE_ID);
      expect(findFailedTemplateModules(() => true)).toEqual(new Map());
    } finally {
      clearTemplateRegistry();
    }
  });

  it('compiles the style file encoded in the id into a javascript module exporting its stylesheet', async () => {
    const ctx = createPluginContext();

    const result = await load(createState({ [STYLE_PATH]: '/* comment */ .a { color: red; }' }), ctx, STYLE_MODULE_ID);

    expect(result).toEqual({ code: expect.stringContaining('sheet.replaceSync(".a { color: red; }");\n\nexport { sheet };'), map: { mappings: '' }, moduleType: 'js' });
    expect(ctx.addWatchFile).toHaveBeenCalledWith(STYLE_PATH);
    expect(compile).not.toHaveBeenCalled();
  });

  it('minifies the style when style minification is enabled', async () => {
    const ctx = createPluginContext();
    const state = { ...createState({ [STYLE_PATH]: '.a {\n  color: #ff0000;\n}' }), minifyStyles: true };

    const result = await load(state, ctx, STYLE_MODULE_ID);

    expect(result).toEqual({ code: expect.stringContaining('sheet.replaceSync(".a{color:red}");'), map: { mappings: '' }, moduleType: 'js' });
  });

  it.each([false, true])('raises an error when the style file cannot be read, deleted once its component compiled (minified: %s)', async (minifyStyles) => {
    await expect(load({ ...createState({}), minifyStyles }, createPluginContext(), STYLE_MODULE_ID)).rejects.toThrow(`Could not find style at ${STYLE_PATH}`);
    await expect(load(createState({}), createPluginContext('server'), STYLE_MODULE_ID)).rejects.toThrow(`Could not find style at ${STYLE_PATH}`);
  });

  it('registers a style module failing to load in its environment, which watches no file, and forgets it once it loads', async () => {
    const failing = `\0${createStyleModuleSpecifier('/src/foo/foo.unknown')}`;
    clearStyleRegistry();
    try {
      await expect(load(createState({}), createPluginContext(), STYLE_MODULE_ID)).rejects.toThrow(`Could not find style at ${STYLE_PATH}`);
      await expect(load(createState({ '/src/foo/foo.unknown': '' }), createPluginContext('server'), failing)).rejects.toThrow('Failed to compile style - /src/foo/foo.unknown');

      expect(findFailedStyleModules(() => true)).toEqual(new Map([[STYLE_MODULE_ID, STYLE_PATH], [failing, '/src/foo/foo.unknown']]));

      await load(createState({ [STYLE_PATH]: '.a {}' }), createPluginContext(), STYLE_MODULE_ID);

      expect(findFailedStyleModules(() => true)).toEqual(new Map([[failing, '/src/foo/foo.unknown']]));
    } finally {
      clearStyleRegistry();
    }
  });

  it('raises an error when the style compilation fails', async () => {
    const stylePath = '/src/foo/foo.unknown';
    const ctx = createPluginContext();

    await expect(load(createState({ [stylePath]: '' }), ctx, `\0${createStyleModuleSpecifier(stylePath)}`)).rejects.toThrow(`Failed to compile style - ${stylePath}\nError: Unsupported stylesheet extension ".unknown"`);
  });
});
