import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../registry/dependency-registry/dependency-registry', () => ({
  findComponentPathsForDependency: vi.fn()
}));

vi.mock('../../registry/import-registry/import-registry', () => ({
  findComponentsForImport: vi.fn()
}));

vi.mock('../../registry/template-registry/template-registry', () => ({
  findComponentPathsForTemplate: vi.fn(),
  findFailedTemplateModules: vi.fn(() => new Map())
}));

vi.mock('../../registry/style-registry/style-registry', () => ({
  findComponentPathsForStyleDependency: vi.fn(),
  findFailedStyleModules: vi.fn(() => new Map())
}));

import type { EnvironmentModuleNode, HookHandler, HotUpdateOptions, Plugin } from 'vite';
import { CLIENT_STRATEGY, SERVER_STRATEGY } from '../../costants/plugin-strategies';
import { findComponentPathsForDependency } from '../../registry/dependency-registry/dependency-registry';
import { findComponentsForImport } from '../../registry/import-registry/import-registry';
import { findComponentPathsForStyleDependency, findFailedStyleModules } from '../../registry/style-registry/style-registry';
import { findComponentPathsForTemplate, findFailedTemplateModules } from '../../registry/template-registry/template-registry';
import { clearTransformRegistry, registerTransformedFile, setFailedComponent } from '../../registry/transform-registry/transform-registry';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { createStyleModuleSpecifier } from '../plugin-utils/plugin.utils';
import { createHotUpdateHook } from './hot-update';

/**
 * `this` context the `hotUpdate` hook is invoked with.
 */
type HotUpdateContext = ThisParameterType<NonNullable<HookHandler<Plugin['hotUpdate']>>>;

/**
 * The state of a plugin rendering in the browser only.
 */
const CLIENT_STATE = { strategies: { client: CLIENT_STRATEGY, server: CLIENT_STRATEGY } } as XaendarPluginState;

/**
 * Path of the file, depended on by components, whose change triggers the hot update.
 */
const BASE_PATH = '/src/base.ts';

/**
 * Module wrapping the changed file itself.
 */
const baseModule = { id: BASE_PATH } as EnvironmentModuleNode;

/**
 * Module of a component depending on the changed file.
 */
const fooModule = { id: '/src/foo.xd.component.ts' } as EnvironmentModuleNode;

/**
 * Module of another component depending on the changed file.
 */
const barModule = { id: '/src/bar.xd.component.ts' } as EnvironmentModuleNode;

/**
 * Builds a mocked `hotUpdate` hook context wired to a `moduleGraph.getModulesByFile` stub.
 *
 * @param modulesByFile - Modules returned by `getModulesByFile`, keyed by file path.
 * @param consumer - The consumer of the environment, the browser by default.
 * @returns The mocked hook context.
 */
function createContext(modulesByFile: Record<string, EnvironmentModuleNode[]>, consumer: 'client' | 'server' = 'client'): HotUpdateContext {
  const modules = Object.values(modulesByFile).flat();
  return {
    environment: {
      name: consumer === 'client' ? 'client' : 'ssr',
      config: { consumer },
      moduleGraph: {
        getModulesByFile: vi.fn((file: string) => modulesByFile[file] ? new Set(modulesByFile[file]) : undefined),
        getModuleById: vi.fn((id: string) => modules.find(module => module.id === id)),
        invalidateModule: vi.fn()
      }
    }
  } as unknown as HotUpdateContext;
}

/**
 * Builds the `hotUpdate` hook options for a change to a file.
 *
 * @param modules - The modules already part of the update, defaults to `[baseModule]`.
 * @param type - The kind of change, defaults to `update`.
 * @param file - The changed file, defaults to `BASE_PATH`.
 * @returns The mocked hook options.
 */
function createOptions(modules: EnvironmentModuleNode[] = [baseModule], type: HotUpdateOptions['type'] = 'update', file = BASE_PATH): HotUpdateOptions {
  return { type, file, timestamp: 42, modules } as unknown as HotUpdateOptions;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('createHotUpdateHook() of an application with catalogs', () => {
  it.each(['i18nRuntime', 'i18nLocale'] as const)('updates nothing for a catalog, followed on its own (%s)', async key => {
    const state = { ...CLIENT_STATE, [key]: { files: new Set(['/project/locale/it.json']), messageModules: new Set() } } as unknown as XaendarPluginState;

    expect(await createHotUpdateHook(state).call(createContext({}), createOptions([baseModule], 'update', '/project/locale/it.json'))).toEqual([]);
  });
});

describe('createHotUpdateHook(CLIENT_STATE)', () => {
  it('leaves the update untouched when no component depends on the changed file', async () => {
    const hook = createHotUpdateHook(CLIENT_STATE);
    const ctx = createContext({});

    vi.mocked(findComponentPathsForDependency).mockReturnValue(undefined);
    expect(await hook.call(ctx, createOptions())).toBeUndefined();

    vi.mocked(findComponentPathsForDependency).mockReturnValue(new Set());
    expect(await hook.call(ctx, createOptions())).toBeUndefined();

    expect(findComponentPathsForDependency).toHaveBeenCalledWith(BASE_PATH);
    expect(findComponentPathsForTemplate).not.toHaveBeenCalled();
    expect(ctx.environment.moduleGraph.invalidateModule).not.toHaveBeenCalled();
  });

  it('hard-invalidates the components of a template just created, which were left without their render function', async () => {
    const templatePath = '/src/foo.xd.component.html';
    vi.mocked(findComponentPathsForDependency).mockReturnValue(undefined);
    vi.mocked(findComponentPathsForTemplate).mockReturnValue(new Set(['/src/foo.xd.component.ts']));
    const hook = createHotUpdateHook(CLIENT_STATE);
    const ctx = createContext({ '/src/foo.xd.component.ts': [fooModule] });

    const result = await hook.call(ctx, createOptions([], 'create', templatePath));

    expect(findComponentPathsForTemplate).toHaveBeenCalledWith(templatePath);
    expect(result).toEqual([fooModule]);
    expect(ctx.environment.moduleGraph.invalidateModule).toHaveBeenCalledWith(fooModule, new Set(), 42, true);
  });

  it('hard-invalidates the components of a stylesheet just created, which were left without their render function', async () => {
    const stylePath = '/src/foo.css';
    vi.mocked(findComponentPathsForDependency).mockReturnValue(undefined);
    vi.mocked(findComponentPathsForTemplate).mockReturnValue(undefined);
    vi.mocked(findComponentPathsForStyleDependency).mockReturnValueOnce(new Set(['/src/foo.xd.component.ts']));
    const hook = createHotUpdateHook(CLIENT_STATE);
    const ctx = createContext({ '/src/foo.xd.component.ts': [fooModule] });

    const result = await hook.call(ctx, createOptions([], 'create', stylePath));

    expect(findComponentPathsForStyleDependency).toHaveBeenCalledWith(stylePath);
    expect(result).toEqual([fooModule]);
    expect(ctx.environment.moduleGraph.invalidateModule).toHaveBeenCalledWith(fooModule, new Set(), 42, true);
  });

  it('leaves the update untouched for a stylesheet that is not created, its module loaded or never failed', async () => {
    const stylePath = '/src/foo.scss';
    vi.mocked(findComponentPathsForDependency).mockReturnValue(undefined);
    vi.mocked(findComponentPathsForStyleDependency).mockReturnValue(new Set(['/src/foo.xd.component.ts']));
    const styleModule = { id: stylePath } as EnvironmentModuleNode;
    const hook = createHotUpdateHook(CLIENT_STATE);

    expect(await hook.call(createContext({ '/src/foo.xd.component.ts': [fooModule] }), createOptions([], 'update', stylePath))).toBeUndefined();
    expect(await hook.call(createContext({}), createOptions([styleModule], 'update', stylePath))).toBeUndefined();
    expect(findComponentPathsForStyleDependency).not.toHaveBeenCalled();
    vi.mocked(findComponentPathsForStyleDependency).mockReset();
  });

  describe('a style module that failed to load', () => {
    /**
     * The id of the module of a stylesheet whose load failed.
     */
    const STYLE_ID = '\0virtual:xaendar-style?path=/src/foo.scss&lang.js';

    /**
     * The module of the stylesheet whose load failed, in the graph of the environment.
     */
    const failedModule = { id: STYLE_ID } as EnvironmentModuleNode;

    afterEach(() => {
      vi.mocked(findComponentPathsForStyleDependency).mockReset();
      vi.mocked(findFailedStyleModules).mockReset();
    });

    beforeEach(() => {
      vi.mocked(findComponentPathsForDependency).mockReturnValue(undefined);
      vi.mocked(findComponentPathsForStyleDependency).mockImplementation(path => path === '/src/foo.scss' ? new Set(['/src/foo.xd.component.ts']) : undefined);
      // The second one of a stylesheet no component holds any more, nor the graph
      vi.mocked(findFailedStyleModules).mockReturnValue(new Map([[STYLE_ID, '/src/foo.scss'], ['\0virtual:xaendar-style?path=/src/old.scss&lang.js', '/src/old.scss']]));
    });

    it.each([
      ['changed, the one failing itself', [] as EnvironmentModuleNode[], 'update' as const, '/src/foo.scss'],
      ['created', [], 'create' as const, '/src/_vars.scss'],
      ['fixed, imported by a module of another stylesheet', [{ id: '/src/_a.scss' } as EnvironmentModuleNode], 'update' as const, '/src/_a.scss'],
      ['deleted', [], 'delete' as const, '/src/_old.less']
    ])('loads it again with its components once a stylesheet is %s, the one it imports maybe', async (_, modules, type, file) => {
      const ctx = createContext({ '/src/foo.xd.component.ts': [fooModule], [STYLE_ID]: [failedModule] });

      const result = await createHotUpdateHook(CLIENT_STATE).call(ctx, createOptions(modules, type, file));

      expect(result).toEqual([...modules, failedModule, fooModule]);
      expect(ctx.environment.moduleGraph.invalidateModule).toHaveBeenCalledWith(failedModule, new Set(), 42, true);
      expect(ctx.environment.moduleGraph.invalidateModule).toHaveBeenCalledWith(fooModule, new Set(), 42, true);
    });

    it('loads again the components of a module the graph of the environment does not hold', async () => {
      const ctx = createContext({ '/src/foo.xd.component.ts': [fooModule] });

      expect(await createHotUpdateHook(CLIENT_STATE).call(ctx, createOptions([], 'create', '/src/_vars.scss'))).toEqual([fooModule]);
    });

    it('leaves it as it is when a file other than a stylesheet changes, or in an environment not holding it', async () => {
      const ctx = createContext({ '/src/foo.xd.component.ts': [fooModule], [STYLE_ID]: [failedModule] });

      expect(await createHotUpdateHook(CLIENT_STATE).call(ctx, createOptions([], 'create', '/src/vars.ts'))).toBeUndefined();
      expect(await createHotUpdateHook(CLIENT_STATE).call(createContext({}, 'server'), createOptions([], 'update', '/src/_vars.scss'))).toEqual([]);
      expect(findFailedStyleModules).toHaveBeenCalledOnce();
    });
  });

  describe('what failed to compile', () => {
    /**
     * The id of the module of a template whose load failed.
     */
    const TEMPLATE_ID = '\0virtual:xaendar-template:/src/bar.html?signals=&chunk=/bar.js';

    /**
     * The module of the template whose load failed, in the graph of the environment.
     */
    const failedModule = { id: TEMPLATE_ID } as EnvironmentModuleNode;

    beforeEach(() => {
      vi.mocked(findComponentPathsForDependency).mockReturnValue(undefined);
      vi.mocked(findComponentPathsForTemplate).mockImplementation(path => path === '/src/bar.html' ? new Set(['/src/bar.xd.component.ts']) : undefined);
      // The second one of a template no component holds any more, nor the graph
      vi.mocked(findFailedTemplateModules).mockReturnValue(new Map([[TEMPLATE_ID, '/src/bar.html'], ['\0virtual:xaendar-template:/src/old.html?signals=&chunk=/old.js', '/src/old.html']]));
      // By the server, whose page the browser never evaluates: its own modules are invalidated too
      setFailedComponent('ssr', '/src/foo.xd.component.ts', true);
    });

    afterEach(() => {
      vi.mocked(findComponentPathsForTemplate).mockReset();
      vi.mocked(findFailedTemplateModules).mockReset();
      clearTransformRegistry();
    });

    it.each(['create', 'update', 'delete'] as const)('is compiled again at the %s of a TypeScript file, which a template may import', async type => {
      const ctx = createContext({ '/src/foo.xd.component.ts': [fooModule], '/src/bar.xd.component.ts': [barModule], [TEMPLATE_ID]: [failedModule] });

      const result = await createHotUpdateHook(CLIENT_STATE).call(ctx, createOptions([], type, '/src/card.xd.component.ts'));

      expect(result).toEqual([failedModule, fooModule, barModule]);
      for (const module of [failedModule, fooModule, barModule]) {
        expect(ctx.environment.moduleGraph.invalidateModule).toHaveBeenCalledWith(module, new Set(), 42, true);
      }
    });

    it('is shown no error of before in the page loaded for it, the environment type-checking compiling it again', async () => {
      const typeCheckQueue = { clearFailure: vi.fn() } as unknown as NonNullable<XaendarPluginState['typeCheckQueue']>;
      const state = { ...CLIENT_STATE, strategies: { client: CLIENT_STRATEGY, server: SERVER_STRATEGY }, typeCheckQueue };
      const modules = { '/src/foo.xd.component.ts': [fooModule] };

      await createHotUpdateHook(state).call(createContext(modules), createOptions([], 'create', '/src/card.ts'));
      expect(typeCheckQueue.clearFailure).toHaveBeenCalledExactlyOnceWith('/src/foo.xd.component.ts');

      const server = { ...state, server: { environments: { client: { hot: { send: vi.fn() }, moduleGraph: { getModulesByFile: vi.fn() } } } } } as unknown as XaendarPluginState;
      await createHotUpdateHook(server).call(createContext(modules, 'server'), createOptions([], 'create', '/src/card.ts'));
      expect(typeCheckQueue.clearFailure).toHaveBeenCalledOnce();
    });

    it('is asked for by the graph of the environment it failed in, which tells whether a module still imports it', async () => {
      const graphs = { client: new Map(), ssr: new Map([['kept', { importers: new Set([barModule]) }], ['left', { importers: new Set() }]]) };
      const environments = Object.fromEntries(Object.entries(graphs).map(([name, graph]) => [name, { moduleGraph: { getModuleById: (id: string) => graph.get(id) } }]));

      await createHotUpdateHook({ ...CLIENT_STATE, server: { environments } } as unknown as XaendarPluginState).call(createContext({}), createOptions([], 'update', '/src/card.ts'));

      const isImported = vi.mocked(findFailedTemplateModules).mock.lastCall![0];
      expect([isImported('ssr', 'kept'), isImported('ssr', 'left'), isImported('client', 'kept')]).toEqual([true, false, false]);
    });

    it('stays as it is when another file changes, or in an environment not holding it', async () => {
      const modules = { '/src/foo.xd.component.ts': [fooModule], [TEMPLATE_ID]: [failedModule] };

      expect(await createHotUpdateHook(CLIENT_STATE).call(createContext(modules), createOptions([], 'create', '/src/card.css'))).toBeUndefined();
      expect(await createHotUpdateHook(CLIENT_STATE).call(createContext({}, 'server'), createOptions([], 'create', '/src/card.ts'))).toEqual([]);
    });
  });

  it('leaves the update untouched when the file created is not the template of a component', async () => {
    vi.mocked(findComponentPathsForDependency).mockReturnValue(undefined);
    vi.mocked(findComponentPathsForTemplate).mockReturnValue(undefined);
    const hook = createHotUpdateHook(CLIENT_STATE);
    const ctx = createContext({});

    expect(await hook.call(ctx, createOptions([], 'create', '/src/new.ts'))).toBeUndefined();
    expect(ctx.environment.moduleGraph.invalidateModule).not.toHaveBeenCalled();
  });

  it('hard-invalidates the dependent components and adds them to the updated modules', async () => {
    vi.mocked(findComponentPathsForDependency).mockReturnValue(new Set(['/src/foo.xd.component.ts', '/src/bar.xd.component.ts', '/src/unloaded.xd.component.ts']));
    const hook = createHotUpdateHook(CLIENT_STATE);
    const ctx = createContext({
      '/src/foo.xd.component.ts': [fooModule],
      '/src/bar.xd.component.ts': [barModule]
    });

    // bar is already part of the update, and must not be duplicated
    const result = await hook.call(ctx, createOptions([baseModule, barModule]));

    expect(result).toEqual([baseModule, barModule, fooModule]);
    expect(ctx.environment.moduleGraph.invalidateModule).toHaveBeenCalledTimes(2);
    expect(ctx.environment.moduleGraph.invalidateModule).toHaveBeenCalledWith(fooModule, new Set(), 42, true);
    expect(ctx.environment.moduleGraph.invalidateModule).toHaveBeenCalledWith(barModule, new Set(), 42, true);
  });

  it('updates the dependent components even when the changed file is not part of the module graph', async () => {
    vi.mocked(findComponentPathsForDependency).mockReturnValue(new Set(['/src/foo.xd.component.ts']));
    const hook = createHotUpdateHook(CLIENT_STATE);

    const result = await hook.call(createContext({ '/src/foo.xd.component.ts': [fooModule] }), createOptions([]));

    expect(result).toEqual([fooModule]);
  });

  it('hard-invalidates the templates importing the changed file, which a soft invalidation would leave compiled from its old metadata', async () => {
    vi.mocked(findComponentPathsForDependency).mockReturnValue(undefined);
    const childPath = '/src/child.xd.component.ts';
    const templateModule = { id: '\0virtual:xaendar-template:/src/parent.xd.component.html?signals=&chunk=/parent.xd.component.js' } as EnvironmentModuleNode;
    const otherImporter = { id: '/src/main.ts' } as EnvironmentModuleNode;
    const idlessImporter = {} as EnvironmentModuleNode;
    const childModule = { id: childPath, importers: new Set([templateModule, otherImporter, idlessImporter]) } as unknown as EnvironmentModuleNode;
    const hook = createHotUpdateHook(CLIENT_STATE);
    const ctx = createContext({ [childPath]: [childModule] });

    const result = await hook.call(ctx, createOptions([childModule], 'update', childPath));

    expect(result).toEqual([childModule, templateModule]);
    expect(ctx.environment.moduleGraph.invalidateModule).toHaveBeenCalledExactlyOnceWith(templateModule, new Set(), 42, true);
  });

  it('invalidates the modules still loading from the changed file, which the dev server relates to it once transformed', async () => {
    vi.mocked(findComponentPathsForDependency).mockReturnValue(undefined);
    const loading = { id: '\0loading', transformResult: null, importers: new Set([fooModule]) } as unknown as EnvironmentModuleNode;
    const loaded = { id: '\0loaded', transformResult: { code: '' } } as EnvironmentModuleNode;
    const state = { ...CLIENT_STATE, modulesByFile: new Map([[BASE_PATH, new Set(['\0loading', '\0loaded', '\0other-environment'])]]) };
    const ctx = createContext({ '\0': [loading, loaded] });

    expect(await createHotUpdateHook(state).call(ctx, createOptions([]))).toEqual([loading, fooModule]);
    expect(ctx.environment.moduleGraph.invalidateModule).toHaveBeenCalledExactlyOnceWith(loading, new Set(), 42);
    expect(await createHotUpdateHook(state).call(ctx, createOptions([], 'update', '/src/other.css'))).toBeUndefined();
  });

  it('compiles again the stylesheets built from the sources a PostCSS plugin scans, once one changes or a file is created', async () => {
    vi.mocked(findComponentPathsForDependency).mockReturnValue(undefined);
    const styleId = `\0${createStyleModuleSpecifier('/src/tw.css')}`;
    const style = { id: styleId, transformResult: { code: '' }, importers: new Set([fooModule]) } as unknown as EnvironmentModuleNode;
    const template = { id: '\0template', transformResult: { code: '' }, importers: new Set() } as unknown as EnvironmentModuleNode;
    const state = { ...CLIENT_STATE, modulesByFile: new Map([['/src/tw.css', new Set([styleId])], ['/src/notes.html', new Set([styleId, '\0template'])]]) };
    const ctx = createContext({ '\0': [style, template] });
    const update = (type: HotUpdateOptions['type'], file: string) => createHotUpdateHook(state).call(ctx, createOptions([], type, file));

    expect(await update('update', '/src/notes.html')).toEqual([style, fooModule]);
    expect(await update('create', '/src/new.html')).toEqual([style, fooModule]);
    expect(ctx.environment.moduleGraph.invalidateModule).toHaveBeenCalledTimes(2);

    // The dev server relates a stylesheet to its module, and what no style was built from changes none
    expect(await update('update', '/src/tw.css')).toBeUndefined();
    expect(await update('update', '/src/other.html')).toBeUndefined();
    expect(await update('create', '/src/new.css')).toBeUndefined();
    expect(ctx.environment.moduleGraph.invalidateModule).toHaveBeenCalledTimes(2);
  });

  it('invalidates the modules loaded while the file created was missing, as the one of a base class', async () => {
    vi.mocked(findComponentPathsForDependency).mockReturnValue(undefined);
    const loaded = { id: '\0loaded', transformResult: { code: '' }, importers: new Set([fooModule]) } as unknown as EnvironmentModuleNode;
    const ctx = createContext({ '\0': [loaded] });

    expect(await createHotUpdateHook({ ...CLIENT_STATE, modulesByFile: new Map([[BASE_PATH, new Set(['\0loaded'])]]) }).call(ctx, createOptions([], 'create'))).toEqual([loaded, fooModule]);
    expect(ctx.environment.moduleGraph.invalidateModule).toHaveBeenCalledExactlyOnceWith(loaded, new Set(), 42);
  });

  it('leaves the update untouched when the changed file is imported by no template', async () => {
    vi.mocked(findComponentPathsForDependency).mockReturnValue(undefined);
    const childModule = { id: BASE_PATH, importers: new Set([fooModule]) } as unknown as EnvironmentModuleNode;
    const ctx = createContext({ [BASE_PATH]: [childModule] });

    expect(await createHotUpdateHook(CLIENT_STATE).call(ctx, createOptions([childModule]))).toBeUndefined();
    expect(ctx.environment.moduleGraph.invalidateModule).not.toHaveBeenCalled();
  });

  it('hard-invalidates the components whose template imports the changed file, so that it is type-checked again', async () => {
    vi.mocked(findComponentPathsForDependency).mockReturnValue(undefined);
    vi.mocked(findComponentsForImport).mockReturnValueOnce(new Set(['/src/foo.xd.component.ts']));
    const ctx = createContext({ '/src/foo.xd.component.ts': [fooModule] });

    const result = await createHotUpdateHook(CLIENT_STATE).call(ctx, createOptions([]));

    expect(findComponentsForImport).toHaveBeenCalledWith(BASE_PATH);
    expect(result).toEqual([fooModule]);
    expect(ctx.environment.moduleGraph.invalidateModule).toHaveBeenCalledWith(fooModule, new Set(), 42, true);
  });

  describe('rendering on the server', () => {
    /**
     * Path of a component the server renders.
     */
    const FOO_PATH = '/src/foo.xd.component.ts';

    /**
     * Builds the state of a plugin rendering on the server, whose dev server holds the given modules of the browser.
     *
     * @param clientModules - The modules the graph of the browser holds, keyed by file path.
     * @returns The state, and the mock sending a message to the browser.
     */
    function createServerState(clientModules: Record<string, EnvironmentModuleNode[]>) {
      const send = vi.fn();
      const state = {
        strategies: { client: CLIENT_STRATEGY, server: SERVER_STRATEGY },
        server: {
          environments: {
            client: {
              name: 'client',
              moduleGraph: { getModulesByFile: vi.fn((file: string) => clientModules[file] ? new Set(clientModules[file]) : undefined) },
              hot: { send }
            }
          }
        }
      } as unknown as XaendarPluginState;
      return { state, send };
    }

    beforeEach(() => {
      clearTransformRegistry();
      vi.mocked(findComponentPathsForDependency).mockReturnValue(undefined);
    });

    it('reloads the page with the strategy of the server when a module only the server evaluates changes', async () => {
      const { state, send } = createServerState({});
      registerTransformedFile('ssr', BASE_PATH);

      await createHotUpdateHook(state).call(createContext({}, 'server'), createOptions());

      expect(send).toHaveBeenCalledExactlyOnceWith({ type: 'full-reload' });
    });

    it('reloads the page for a module of the server the browser only imports or watches, its graph holding it unloaded', async () => {
      const { state, send } = createServerState({ [BASE_PATH]: [baseModule] });
      registerTransformedFile('ssr', BASE_PATH);

      await createHotUpdateHook(state).call(createContext({}, 'server'), createOptions());

      expect(send).toHaveBeenCalledExactlyOnceWith({ type: 'full-reload' });
    });

    it('leaves the reload to the browser for a module its environment transformed too', async () => {
      const { state, send } = createServerState({ [BASE_PATH]: [baseModule] });
      registerTransformedFile('ssr', BASE_PATH);
      registerTransformedFile('client', BASE_PATH);

      await createHotUpdateHook(state).call(createContext({}, 'server'), createOptions());

      expect(send).not.toHaveBeenCalled();
    });

    it('reloads the page for a file the modules of the server only read, such as a template, unless the graph of the browser holds it', async () => {
      const template = { id: '/src/foo.xd.component.html' } as EnvironmentModuleNode;
      const unread = createServerState({});
      const read = createServerState({ '/src/foo.xd.component.html': [template] });

      await createHotUpdateHook(unread.state).call(createContext({}, 'server'), createOptions([template], 'update', '/src/foo.xd.component.html'));
      await createHotUpdateHook(read.state).call(createContext({}, 'server'), createOptions([template], 'update', '/src/foo.xd.component.html'));

      expect(unread.send).toHaveBeenCalledExactlyOnceWith({ type: 'full-reload' });
      expect(read.send).not.toHaveBeenCalled();
    });

    it('reloads the page for a file a module of the server is still loading from', async () => {
      const { state, send } = createServerState({});
      const loading = { id: '\0loading', transformResult: null, importers: new Set<EnvironmentModuleNode>() } as unknown as EnvironmentModuleNode;

      await createHotUpdateHook({ ...state, modulesByFile: new Map([[BASE_PATH, new Set(['\0loading'])]]) }).call(createContext({ '\0': [loading] }, 'server'), createOptions([]));

      expect(send).toHaveBeenCalledExactlyOnceWith({ type: 'full-reload' });
    });

    it('reloads the page for a component only the server evaluates, compiled again for a file it does not evaluate', async () => {
      // The graph of the browser holds the component too, watched by the template of the one rendering it
      const { state, send } = createServerState({ [FOO_PATH]: [fooModule] });
      registerTransformedFile('ssr', FOO_PATH);
      vi.mocked(findComponentPathsForDependency).mockReturnValue(new Set([FOO_PATH]));

      const result = await createHotUpdateHook(state).call(createContext({ [FOO_PATH]: [fooModule] }, 'server'), createOptions([], 'update', '/src/types.d.ts'));

      expect(result).toEqual([fooModule]);
      expect(send).toHaveBeenCalledExactlyOnceWith({ type: 'full-reload' });
    });

    it('leaves the reload to the browser for a component it evaluates too', async () => {
      const { state, send } = createServerState({ [FOO_PATH]: [fooModule] });
      registerTransformedFile('ssr', FOO_PATH);
      registerTransformedFile('client', FOO_PATH);
      vi.mocked(findComponentPathsForDependency).mockReturnValue(new Set([FOO_PATH]));

      await createHotUpdateHook(state).call(createContext({ [FOO_PATH]: [fooModule] }, 'server'), createOptions([], 'update', '/src/types.d.ts'));

      expect(send).not.toHaveBeenCalled();
    });

    it('does not reload the page for a file the server does not evaluate, nor in the environment of the browser', async () => {
      const { state, send } = createServerState({});
      registerTransformedFile('client', BASE_PATH);

      await createHotUpdateHook(state).call(createContext({}, 'server'), createOptions([]));
      await createHotUpdateHook(state).call(createContext({}), createOptions());

      expect(send).not.toHaveBeenCalled();
    });
  });
});
