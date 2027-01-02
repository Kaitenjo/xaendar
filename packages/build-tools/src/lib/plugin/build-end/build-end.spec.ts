import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';

vi.mock('@xaendar/language-core', () => ({
  getLanguageService: vi.fn()
}));

vi.mock('../../utils/template-type-check/template-type-check.utils', () => ({
  reportTemplateDiagnostics: vi.fn()
}));

vi.mock('../../utils/type-check/type-check.utils', () => ({
  collectProjectDiagnostics: vi.fn(),
  formatTypeDiagnostics: vi.fn()
}));

import { getLanguageService } from '@xaendar/language-core';
import type { PluginContext } from 'rolldown';
import { CLIENT_STRATEGY, SERVER_STRATEGY } from '../../costants/plugin-strategies';
import type { TemplateTypeCheck } from '../../types/template-type-check.type';
import { reportTemplateDiagnostics } from '../../utils/template-type-check/template-type-check.utils';
import { collectProjectDiagnostics, formatTypeDiagnostics } from '../../utils/type-check/type-check.utils';
import { createBuildEndHook } from './build-end';

/**
 * Language service returned by the mocked `getLanguageService`.
 */
const LANGUAGE_SERVICE = {} as ReturnType<typeof getLanguageService>;

/**
 * Builds a plugin state for a test to assert on.
 *
 * @param isBuild - Whether the plugin runs in a build.
 * @returns The mocked plugin state.
 */
function createState(isBuild: boolean): XaendarPluginState {
  return {
    compilerOptions: { strict: true },
    projectFileNames: ['/project/src/main.ts'],
    isBuild,
    logError: vi.fn(),
    strategies: { client: CLIENT_STRATEGY, server: SERVER_STRATEGY }
  } as unknown as XaendarPluginState;
}

/**
 * Builds a mocked `buildEnd` hook plugin context, whose `error` throws as Vite's does.
 *
 * @param consumer - The consumer of the environment, the browser by default.
 * @returns The mocked plugin context.
 */
function createPluginContext(consumer: 'client' | 'server' = 'client'): PluginContext {
  return {
    error: vi.fn((message: string) => { throw new Error(message); }),
    warn: vi.fn(),
    environment: { config: { consumer } }
  } as unknown as PluginContext;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getLanguageService).mockReturnValue(LANGUAGE_SERVICE);
  vi.mocked(collectProjectDiagnostics).mockReturnValue([]);
});

describe('createBuildEndHook()', () => {
  it('type-checks the whole program of the project in a build', () => {
    const state = createState(true);
    const ctx = createPluginContext();

    createBuildEndHook(state).call(ctx);

    expect(getLanguageService).toHaveBeenCalledWith(state.compilerOptions, state.projectFileNames);
    expect(collectProjectDiagnostics).toHaveBeenCalledWith(LANGUAGE_SERVICE);
    expect(state.logError).not.toHaveBeenCalled();
    expect(ctx.error).not.toHaveBeenCalled();
  });

  it('logs the type errors and fails the build', () => {
    vi.mocked(collectProjectDiagnostics).mockReturnValue(['first', 'second'] as unknown as ReturnType<typeof collectProjectDiagnostics>);
    vi.mocked(formatTypeDiagnostics).mockReturnValue('main.ts(1,7): error TS2322');
    const state = createState(true);

    expect(() => createBuildEndHook(state).call(createPluginContext())).toThrow('Type check failed - 2 error(s)');
    expect(formatTypeDiagnostics).toHaveBeenCalledWith(['first', 'second']);
    expect(state.logError).toHaveBeenCalledWith('', '[TypeChecker] Type check failed\nmain.ts(1,7): error TS2322');
  });

  it('does not type-check in the dev server, nor a build that already failed', () => {
    createBuildEndHook(createState(false)).call(createPluginContext());
    createBuildEndHook(createState(true)).call(createPluginContext(), new Error('boom'));

    expect(collectProjectDiagnostics).not.toHaveBeenCalled();
  });

  it('does not type-check the build of the server, checked by the one of the browser', () => {
    createBuildEndHook(createState(true)).call(createPluginContext('server'));

    expect(collectProjectDiagnostics).not.toHaveBeenCalled();
  });

  it('finds the modules the application always loads as it starts, whose pages preload them, unless the server renders them', async () => {
    const context = {
      ...createPluginContext(),
      getModuleIds: () => ['/src/main.ts'],
      getModuleInfo: (id: string) => ({ isEntry: id === '/src/main.ts', importedIds: [], dynamicallyImportedIds: id === '/src/main.ts' ? ['/src/bootstrap.ts'] : [] }),
      resolve: async () => ({ id: '/src/bootstrap.ts' })
    } as unknown as PluginContext;
    const state: XaendarPluginState = { ...createState(true), modulePreload: true, host: { readFile: () => 'await import("./bootstrap");' } as unknown as XaendarPluginState['host'] };

    await createBuildEndHook(state).call(context);
    expect(state.startModules).toEqual(new Map([['/src/main.ts', ['/src/bootstrap.ts']]]));

    const rendered: XaendarPluginState = { ...state, startModules: undefined, ssr: { entry: 'src/entry-server.ts' } };
    await createBuildEndHook(rendered).call(context);
    expect(rendered.startModules).toBeUndefined();
  });

  describe('with the type-checks of the templates left by the transform hook', () => {
    /**
     * Builds the type-check of the template of a component.
     *
     * @param componentPath - The path of the component.
     * @returns The type-check.
     */
    const check = (componentPath: string) => ({ componentPath }) as TemplateTypeCheck;

    it('runs them all on one program, then type-checks the whole program', () => {
      const state = createState(true);
      const checks = [check('/src/a.ts'), check('/src/b.ts')];
      state.pendingTypeChecks = checks;
      const context = createPluginContext();
      vi.mocked(reportTemplateDiagnostics).mockReturnValue(undefined);

      createBuildEndHook(state).call(context, undefined);

      expect(reportTemplateDiagnostics).toHaveBeenNthCalledWith(1, expect.any(Function), state, LANGUAGE_SERVICE, checks[0]);
      expect(reportTemplateDiagnostics).toHaveBeenNthCalledWith(2, expect.any(Function), state, LANGUAGE_SERVICE, checks[1]);
      vi.mocked(reportTemplateDiagnostics).mock.calls[0][0]('a warning');
      expect(context.warn).toHaveBeenCalledWith('a warning');
      expect(getLanguageService).toHaveBeenCalledOnce();
      expect(collectProjectDiagnostics).toHaveBeenCalledWith(LANGUAGE_SERVICE);
      expect(state.pendingTypeChecks).toBeUndefined();
    });

    it.each([
      ['one component', [['error'], undefined], 'Failed to compile component - /src/a.ts'],
      ['several components', [['error'], ['error']], 'Failed to compile components - /src/a.ts, /src/b.ts']
    ])('fails the build naming the components whose templates have errors: %s', (_name, failures, message) => {
      const state = createState(true);
      state.pendingTypeChecks = [check('/src/a.ts'), check('/src/b.ts')];
      vi.mocked(reportTemplateDiagnostics).mockReturnValueOnce(failures[0]).mockReturnValueOnce(failures[1]);

      expect(() => createBuildEndHook(state).call(createPluginContext(), undefined)).toThrow(message);
    });

    it('names once, with them, the components the transform hook could not compile, and tells the errors of the program too', () => {
      const state = createState(true);
      state.failedComponents = new Set(['/src/c.ts', '/src/a.ts']);
      state.failedTemplates = new Set(['/src/c.html']);
      state.pendingTypeChecks = [check('/src/a.ts'), check('/src/b.ts')];
      vi.mocked(reportTemplateDiagnostics).mockReturnValue(['error']);
      vi.mocked(collectProjectDiagnostics).mockReturnValue(['first'] as unknown as ReturnType<typeof collectProjectDiagnostics>);

      expect(() => createBuildEndHook(state).call(createPluginContext(), undefined)).toThrow('Failed to compile components - /src/c.ts, /src/a.ts, /src/b.ts');
      expect(state.logError).toHaveBeenCalledExactlyOnceWith('', expect.stringContaining('[TypeChecker] Type check failed'));
      // Nothing is left for the next build of the watch mode
      expect(state).toMatchObject({ failedComponents: undefined, failedTemplates: undefined, pendingTypeChecks: undefined });
    });

    it('tells their errors when the build failed for another reason, leaving it its error', () => {
      const state = createState(true);
      const context = createPluginContext();
      state.pendingTypeChecks = [check('/src/a.ts')];
      vi.mocked(reportTemplateDiagnostics).mockReturnValue(['error']);

      createBuildEndHook(state).call(context, new Error('boom'));

      expect(reportTemplateDiagnostics).toHaveBeenCalledOnce();
      expect(collectProjectDiagnostics).not.toHaveBeenCalled();
      expect(context.error).not.toHaveBeenCalled();
      expect(state.pendingTypeChecks).toBeUndefined();
    });

    it('leaves them to the environment of the browser in the build of the server', () => {
      const state = createState(true);
      const checks = [check('/src/a.ts')];
      state.pendingTypeChecks = checks;

      createBuildEndHook(state).call(createPluginContext('server'), undefined);

      expect(state.pendingTypeChecks).toBe(checks);
    });
  });
});
