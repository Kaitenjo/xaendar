import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findFailedComponents, setFailedComponent } from '../../registry/transform-registry/transform-registry';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';

vi.mock('@xaendar/compiler', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@xaendar/compiler')>();
  return {
    ...actual,
    invalidateDeclarationFiles: vi.fn()
  };
});

vi.mock('@xaendar/language-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@xaendar/language-core')>();
  return {
    ...actual,
    invalidateRealFiles: vi.fn(),
    removeRealFile: vi.fn()
  };
});

vi.mock('../../registry/dependency-registry/dependency-registry', () => ({
  clearDependenciesForComponent: vi.fn(),
  findComponentPathsForDependency: vi.fn()
}));

vi.mock('../../registry/import-registry/import-registry', () => ({
  clearImportToComponents: vi.fn(),
  clearComponentToImports: vi.fn(),
  findComponentsForImport: vi.fn()
}));

vi.mock('../../registry/metadata-registry/metadata-registry', () => ({
  clearMetadataForFile: vi.fn()
}));

vi.mock('../../registry/shim-registry/shim-registry', () => ({
  removeShims: vi.fn()
}));

vi.mock('../../registry/style-registry/style-registry', () => ({
  clearStyleDependenciesForComponent: vi.fn(),
  findComponentPathsForStyleDependency: vi.fn()
}));

vi.mock('../../registry/template-registry/template-registry', () => ({
  findComponentPathsForTemplate: vi.fn(),
  findFailedTemplateModules: vi.fn(() => []),
  removeComponentPath: vi.fn()
}));

vi.mock('../../utils/path-resolvers/path-resolvers.utils', () => ({ invalidateResolvedPaths: vi.fn() }));

import { invalidateDeclarationFiles } from '@xaendar/compiler';
import { invalidateRealFiles, removeRealFile } from '@xaendar/language-core';
import { PluginContext } from 'rolldown';
import { RESOLVED_TEMPLATE_MODULE_PREFIX } from '../../costants/template-module-prefix';
import { clearDependenciesForComponent, findComponentPathsForDependency } from '../../registry/dependency-registry/dependency-registry';
import { clearComponentToImports, clearImportToComponents, findComponentsForImport } from '../../registry/import-registry/import-registry';
import { clearMetadataForFile } from '../../registry/metadata-registry/metadata-registry';
import { removeShims } from '../../registry/shim-registry/shim-registry';
import { clearStyleDependenciesForComponent, findComponentPathsForStyleDependency } from '../../registry/style-registry/style-registry';
import { findComponentPathsForTemplate, removeComponentPath } from '../../registry/template-registry/template-registry';
import { invalidateResolvedPaths } from '../../utils/path-resolvers/path-resolvers.utils';
import { createWatchChangeHook, handleHtmlDelete, handleStyleDelete, handleTsDelete } from './watch-change';

/**
 * Builds a fresh `XaendarPluginState` with mocked `setLogger`/`logError`, for a test to assert on.
 *
 * @returns The mocked plugin state.
 */
function createState(): XaendarPluginState {
  return {
    host: {} as XaendarPluginState['host'],
    compilerOptions: {} as XaendarPluginState['compilerOptions'],
    projectFileNames: [],
    customElements: [],
    strictEvents: true,
    security: {},
    styles: [],
    minifyStyles: false,
    isBuild: false,
    root: '/project',
    staticReport: false,
    logInfo: vi.fn(),
    setLogger: vi.fn(),
    logError: vi.fn(),
    strategies: {} as XaendarPluginState['strategies']
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('handleTsDelete()', () => {
  it('tears down every registry entry for the deleted component', () => {
    const state = createState();
    vi.mocked(findComponentsForImport).mockReturnValue(undefined);

    setFailedComponent('client', '/src/foo.xd.component.ts', true);
    setFailedComponent('ssr', '/src/foo.xd.component.ts', true);

    handleTsDelete('/src/foo.xd.component.ts', state);

    expect(findFailedComponents()).toEqual(new Set());
    expect(removeShims).toHaveBeenCalledWith('/src/foo.xd.component.ts');
    expect(removeRealFile).toHaveBeenCalledWith('/src/foo.xd.component.ts');
    expect(removeComponentPath).toHaveBeenCalledWith('/src/foo.xd.component.ts');
    expect(clearStyleDependenciesForComponent).toHaveBeenCalledWith('/src/foo.xd.component.ts');
    expect(clearDependenciesForComponent).toHaveBeenCalledWith('/src/foo.xd.component.ts');
    expect(clearMetadataForFile).toHaveBeenCalledWith('/src/foo.xd.component.ts');
    expect(clearImportToComponents).toHaveBeenCalledWith('/src/foo.xd.component.ts');
    expect(clearComponentToImports).toHaveBeenCalledWith('/src/foo.xd.component.ts');
    expect(state.logError).not.toHaveBeenCalled();
  });

  it('invalidates and warns every component that still imports the deleted file', () => {
    const state = createState();
    vi.mocked(findComponentsForImport).mockReturnValue(new Set(['/src/a.xd.component.ts', '/src/b.xd.component.ts']));

    handleTsDelete('/src/foo.xd.component.ts', state);

    expect(removeShims).toHaveBeenCalledWith('/src/a.xd.component.ts');
    expect(removeShims).toHaveBeenCalledWith('/src/b.xd.component.ts');
    expect(state.logError).toHaveBeenCalledWith('', 'Component "/src/foo.xd.component.ts" was deleted but is still imported by "/src/a.xd.component.ts". Update its @import statement.');
    expect(state.logError).toHaveBeenCalledWith('', 'Component "/src/foo.xd.component.ts" was deleted but is still imported by "/src/b.xd.component.ts". Update its @import statement.');
  });
});

describe('handleHtmlDelete()', () => {
  it('does nothing when no component references the deleted template', () => {
    vi.mocked(findComponentPathsForTemplate).mockReturnValue(undefined);

    handleHtmlDelete('/src/foo.xd.component.html');

    expect(removeShims).not.toHaveBeenCalled();
  });

  it('removes the virtual shim for every component referencing the deleted template', () => {
    vi.mocked(findComponentPathsForTemplate).mockReturnValue(new Set(['/src/foo.xd.component.ts']));

    handleHtmlDelete('/src/foo.xd.component.html');

    expect(removeShims).toHaveBeenCalledWith('/src/foo.xd.component.ts');
  });
});

describe('handleStyleDelete()', () => {
  it('does nothing when no component depends on the deleted stylesheet', () => {
    vi.mocked(findComponentPathsForStyleDependency).mockReturnValue(undefined);

    handleStyleDelete('/src/foo.css');

    expect(removeShims).not.toHaveBeenCalled();
  });

  it('removes the virtual shim for every component depending on the deleted stylesheet', () => {
    vi.mocked(findComponentPathsForStyleDependency).mockReturnValue(new Set(['/src/foo.xd.component.ts']));

    handleStyleDelete('/src/foo.css');

    expect(removeShims).toHaveBeenCalledWith('/src/foo.xd.component.ts');
  });
});

describe('createWatchChangeHook()', () => {
  it('has the configuration of TypeScript read again, whatever file changed', () => {
    const forgetTsConfig = vi.fn();

    createWatchChangeHook(createState(), forgetTsConfig).call({} as PluginContext, '/project/src/foo.xd.component.html', { event: 'update' });

    expect(forgetTsConfig).toHaveBeenCalledOnce();
  });

  it.each(['create', 'update', 'delete'] as const)('tells the type-check, the metadata and the resolvers of Vite to read the disk again after a %s', event => {
    const hook = createWatchChangeHook(createState(), vi.fn());
    vi.mocked(findComponentsForImport).mockReturnValue(undefined);
    vi.mocked(findComponentPathsForStyleDependency).mockReturnValue(undefined);

    hook.call({} as PluginContext, '/src/types.ts', { event });

    expect(invalidateRealFiles).toHaveBeenCalledTimes(1);
    expect(invalidateDeclarationFiles).toHaveBeenCalledTimes(1);
    expect(invalidateResolvedPaths).toHaveBeenCalledTimes(1);
  });

  it.each(['create', 'update', 'delete'] as const)('forgets the metadata the file declares after a %s, which the templates importing it read again', event => {
    const hook = createWatchChangeHook(createState(), vi.fn());
    vi.mocked(findComponentsForImport).mockReturnValue(undefined);
    vi.mocked(findComponentPathsForStyleDependency).mockReturnValue(undefined);

    hook.call({} as PluginContext, '/src/child.xd.component.ts', { event });

    expect(clearMetadataForFile).toHaveBeenCalledWith('/src/child.xd.component.ts');
  });

  it('forgets the metadata of the files depending on the file, whose classes inherit from its classes', () => {
    const hook = createWatchChangeHook(createState(), vi.fn());
    vi.mocked(findComponentPathsForDependency).mockReturnValue(new Set(['/src/child.xd.component.ts', '/src/tip.directive.ts']));

    hook.call({} as PluginContext, '/src/base.ts', { event: 'update' });

    expect(findComponentPathsForDependency).toHaveBeenCalledWith('/src/base.ts');
    expect(vi.mocked(clearMetadataForFile).mock.calls).toEqual([['/src/base.ts'], ['/src/child.xd.component.ts'], ['/src/tip.directive.ts']]);
  });

  it('ignores change events other than "delete"', () => {
    const state = createState();
    const hook = createWatchChangeHook(state, vi.fn());
    vi.mocked(findComponentsForImport).mockReturnValue(undefined);

    hook.call({} as PluginContext, '/src/foo.xd.component.ts', { event: 'create' });

    expect(removeRealFile).not.toHaveBeenCalled();
  });

  it('dispatches to the TS-delete handler for component TS files', () => {
    const state = createState();
    const hook = createWatchChangeHook(state, vi.fn());
    vi.mocked(findComponentsForImport).mockReturnValue(undefined);

    hook.call({} as PluginContext, '/src/foo.xd.component.ts', { event: 'delete' });

    expect(removeRealFile).toHaveBeenCalledWith('/src/foo.xd.component.ts');
  });

  it('dispatches to the HTML-delete handler for component template files', () => {
    const state = createState();
    const hook = createWatchChangeHook(state, vi.fn());
    vi.mocked(findComponentPathsForTemplate).mockReturnValue(undefined);

    hook.call({} as PluginContext, '/src/foo.xd.component.html', { event: 'delete' });

    expect(removeRealFile).not.toHaveBeenCalled();
    expect(findComponentPathsForTemplate).toHaveBeenCalledWith('/src/foo.xd.component.html');
  });

  it('checks again what has type errors, forgetting the ones of the file and of the components of a template', () => {
    const calls = new Array<string>();
    const typeCheckQueue = { recheck: () => calls.push('recheck'), forget: (path: string) => calls.push(path) } as unknown as XaendarPluginState['typeCheckQueue'];
    const hook = createWatchChangeHook({ ...createState(), typeCheckQueue }, vi.fn());

    vi.mocked(findComponentPathsForTemplate).mockReturnValue(new Set(['/src/foo.xd.component.ts']));
    hook.call({} as PluginContext, '/src/foo.xd.component.html', { event: 'update' });
    vi.mocked(findComponentPathsForTemplate).mockReturnValue(undefined);
    hook.call({} as PluginContext, '/src/util.ts', { event: 'update' });

    expect(calls).toEqual(['recheck', '/src/foo.xd.component.html', '/src/foo.xd.component.ts', 'recheck', '/src/util.ts']);
  });

  it('compiles again the templates importing the file for the specs, in every environment, Vitest having no hot updates', () => {
    const createEnvironment = () => {
      const template = { id: `${RESOLVED_TEMPLATE_MODULE_PREFIX}/src/parent.xd.component.html` };
      const moduleGraph = {
        getModulesByFile: (path: string) => path === '/src/kid.xd.component.ts' ? new Set([{ importers: new Set([template]) }]) : undefined,
        invalidateModule: vi.fn()
      };
      return { template, moduleGraph, config: { consumer: 'client' } };
    };
    const environments = { client: createEnvironment(), ssr: createEnvironment() };
    const state = { ...createState(), strategies: { client: {} }, server: { environments } } as unknown as XaendarPluginState;

    createWatchChangeHook(state, vi.fn()).call({} as PluginContext, '/src/kid.xd.component.ts', { event: 'update' });
    expect(environments.client.moduleGraph.invalidateModule).not.toHaveBeenCalled();

    const hook = createWatchChangeHook({ ...state, specs: true }, vi.fn());
    hook.call({} as PluginContext, '/src/kid.xd.component.ts', { event: 'update' });
    hook.call({} as PluginContext, '/src/unrelated.ts', { event: 'update' });
    for (const { template, moduleGraph } of Object.values(environments)) {
      expect(moduleGraph.invalidateModule.mock.calls.map(([module]) => module)).toEqual([template]);
    }
  });

  it('dispatches to the style-delete handler for any other deleted file', () => {
    const state = createState();
    const hook = createWatchChangeHook(state, vi.fn());
    vi.mocked(findComponentPathsForStyleDependency).mockReturnValue(undefined);

    hook.call({} as PluginContext, '/src/foo.css', { event: 'delete' });

    expect(findComponentPathsForStyleDependency).toHaveBeenCalledWith('/src/foo.css');
  });
});
