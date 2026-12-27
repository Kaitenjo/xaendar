import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';

vi.mock('@xaendar/language-core', () => ({
  getLanguageService: vi.fn()
}));

vi.mock('../../registry/dependency-registry/dependency-registry', () => ({
  registerDependency: vi.fn()
}));

vi.mock('../../utils/project-dependencies/project-dependencies.utils', () => ({
  collectProjectDependencies: vi.fn(() => [])
}));

vi.mock('../../utils/template-type-check/template-type-check.utils', () => ({
  reportTemplateDiagnostics: vi.fn()
}));

vi.mock('../../utils/type-check/type-check.utils', () => ({
  collectFileDiagnostics: vi.fn(() => []),
  formatTypeDiagnostics: vi.fn(() => 'formatted')
}));

import { getLanguageService } from '@xaendar/language-core';
import { registerDependency } from '../../registry/dependency-registry/dependency-registry';
import type { TemplateTypeCheck } from '../../types/template-type-check.type';
import { collectProjectDependencies } from '../../utils/project-dependencies/project-dependencies.utils';
import { reportTemplateDiagnostics } from '../../utils/template-type-check/template-type-check.utils';
import { collectFileDiagnostics, formatTypeDiagnostics } from '../../utils/type-check/type-check.utils';
import { TypeCheckQueue } from './type-check-queue.model';

/**
 * The program of the mocked language service, holding every shim.
 */
const PROGRAM = { getSourceFile: vi.fn<(fileName: string) => object | undefined>(() => ({})) };

/**
 * The mocked language service.
 */
const LANGUAGE_SERVICE = { getProgram: () => PROGRAM } as unknown as ReturnType<typeof getLanguageService>;

/**
 * Builds the plugin state of a dev server, whose logger, watcher and channel to the browser are mocked.
 *
 * @param server - Whether the state holds a dev server.
 * @returns The state.
 */
function createState(server = true): XaendarPluginState {
  return {
    compilerOptions: { strict: true },
    projectFileNames: ['/src/main.ts'],
    logError: vi.fn(),
    server: server ? {
      config: { logger: { warn: vi.fn() } },
      watcher: { add: vi.fn() },
      environments: { client: { hot: { send: vi.fn() } } }
    } : undefined
  } as unknown as XaendarPluginState;
}

/**
 * Builds the type-check of the template of a component.
 *
 * @param componentPath - The path of the component.
 * @param shimPath - The path of its shim.
 * @returns The type-check.
 */
const check = (componentPath: string, shimPath = `${componentPath}.__typecheck__.ts`) => ({ componentPath, shimPath }) as TemplateTypeCheck;

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.mocked(getLanguageService).mockReturnValue(LANGUAGE_SERVICE);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('TypeCheckQueue', () => {
  it('checks the files and the templates queued together, once the files served pause, on the language service of the project', async () => {
    const state = createState();
    const queue = new TypeCheckQueue(state);
    queue.queueTemplate(check('/src/a.ts'));
    queue.queueFile('/src/util.ts');
    await vi.advanceTimersByTimeAsync(60);
    queue.queueTemplate(check('/src/b.ts'));

    await vi.advanceTimersByTimeAsync(299);
    expect(getLanguageService).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(getLanguageService).toHaveBeenCalledOnce();
    expect(getLanguageService).toHaveBeenCalledWith(state.compilerOptions, state.projectFileNames);
    expect(collectFileDiagnostics).toHaveBeenCalledWith(LANGUAGE_SERVICE, '/src/util.ts');
    expect(vi.mocked(reportTemplateDiagnostics).mock.calls.map(([, , , templateCheck]) => templateCheck.componentPath)).toEqual(['/src/a.ts', '/src/b.ts']);
  });

  it('checks the template of a component served again once, with its last check', async () => {
    const queue = new TypeCheckQueue(createState());
    queue.queueTemplate({ ...check('/src/a.ts'), templateSource: 'old' });
    queue.queueTemplate({ ...check('/src/a.ts'), templateSource: 'new' });

    await vi.runAllTimersAsync();

    expect(reportTemplateDiagnostics).toHaveBeenCalledOnce();
    expect(vi.mocked(reportTemplateDiagnostics).mock.calls[0][3].templateSource).toBe('new');
  });

  it('checks the templates of the components of one file, each on its shim', async () => {
    const queue = new TypeCheckQueue(createState());
    queue.queueTemplate(check('/src/a.ts', '/src/a.ts.First.__typecheck__.ts'));
    queue.queueTemplate(check('/src/a.ts', '/src/a.ts.Second.__typecheck__.ts'));

    await vi.runAllTimersAsync();

    expect(vi.mocked(reportTemplateDiagnostics).mock.calls.map(call => call[3].shimPath)).toEqual(['/src/a.ts.First.__typecheck__.ts', '/src/a.ts.Second.__typecheck__.ts']);
  });

  it('waits for a pause of every module served, a template or a stylesheet too, and for none without checks queued', async () => {
    const queue = new TypeCheckQueue(createState());
    queue.postpone();
    expect(vi.getTimerCount()).toBe(0);

    queue.queueFile('/src/util.ts');
    await vi.advanceTimersByTimeAsync(200);
    queue.postpone();
    await vi.advanceTimersByTimeAsync(299);
    expect(getLanguageService).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(collectFileDiagnostics).toHaveBeenCalledOnce();
  });

  it('checks thirty seconds later at most while modules keep being served, then every check to the end', async () => {
    const queue = new TypeCheckQueue(createState());
    vi.mocked(collectFileDiagnostics).mockImplementation(() => {
      // The server serves a module meanwhile
      queue.postpone();
      return [];
    });
    queue.queueFile('/src/a.ts');
    queue.queueFile('/src/b.ts');
    for (let i = 0; i < 299; i++) {
      await vi.advanceTimersByTimeAsync(100);
      queue.postpone();
    }

    expect(collectFileDiagnostics).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(collectFileDiagnostics).toHaveBeenCalledTimes(2);

    // The queue is empty: the next check waits for a pause again
    await vi.runAllTimersAsync();
    queue.queueFile('/src/c.ts');
    await vi.advanceTimersByTimeAsync(299);
    expect(collectFileDiagnostics).toHaveBeenCalledTimes(2);
    vi.mocked(collectFileDiagnostics).mockReset().mockReturnValue([]);
  });

  describe('while the checks take long', () => {
    /**
     * What happens in the thread, in order: the checks, and what the server does between them.
     */
    let events: string[];
    /**
     * What `performance.now()` gives: each check takes 20 ms.
     */
    let elapsed: number;

    beforeEach(() => {
      events = [];
      elapsed = 0;
      vi.spyOn(performance, 'now').mockImplementation(() => elapsed);
      vi.mocked(collectFileDiagnostics).mockImplementation((_languageService, fileName) => {
        events.push(fileName);
        elapsed += 20;
        return [];
      });
      vi.mocked(reportTemplateDiagnostics).mockImplementation((_warn, _state, _languageService, { componentPath }) => {
        events.push(componentPath);
        elapsed += 20;
        return undefined;
      });
    });

    afterEach(() => {
      vi.mocked(performance.now).mockRestore();
      vi.mocked(collectFileDiagnostics).mockReset().mockReturnValue([]);
      vi.mocked(reportTemplateDiagnostics).mockReset();
    });

    /**
     * Queues two files and three templates, then runs the first slice of their checks, which stops after 25 ms.
     *
     * @param state - The plugin state.
     * @returns The queue.
     */
    const runFirstSlice = async (state = createState()): Promise<TypeCheckQueue> => {
      const queue = new TypeCheckQueue(state);
      queue.queueFile('/src/a.ts');
      queue.queueFile('/src/b.ts');
      ['/src/c.ts', '/src/d.ts', '/src/e.ts'].forEach(path => queue.queueTemplate(check(path)));
      vi.advanceTimersToNextTimer();
      expect(events).toEqual(['/src/a.ts', '/src/b.ts']);
      return queue;
    };

    it('gives the thread back every 25 ms, checking the rest at once while nothing is served', async () => {
      await runFirstSlice();
      setImmediate(() => events.push('server'));
      await vi.advanceTimersByTimeAsync(100);

      expect(events).toEqual(['/src/a.ts', '/src/b.ts', 'server', '/src/c.ts', '/src/d.ts', '/src/e.ts']);
      expect(getLanguageService).toHaveBeenCalledTimes(3);
    });

    it('leaves what is not checked yet to the next pause once a module is served, each template with its last check', async () => {
      const queue = await runFirstSlice();
      queue.queueTemplate({ ...check('/src/d.ts'), templateSource: 'new' });
      await vi.advanceTimersByTimeAsync(299);
      expect(events).toEqual(['/src/a.ts', '/src/b.ts']);

      await vi.advanceTimersByTimeAsync(100);
      expect(events).toEqual(['/src/a.ts', '/src/b.ts', '/src/c.ts', '/src/d.ts', '/src/e.ts']);
      expect(vi.mocked(reportTemplateDiagnostics).mock.calls[1][3].templateSource).toBe('new');
    });

    it('shows together in the overlay the errors found before and after an interruption, the ones of a file checked again once', async () => {
      const state = createState();
      vi.mocked(formatTypeDiagnostics).mockReturnValueOnce('a').mockReturnValueOnce('b').mockReturnValueOnce('b again');
      vi.mocked(collectFileDiagnostics).mockImplementation(() => {
        elapsed += 20;
        return ['diagnostic'] as never;
      });
      const queue = new TypeCheckQueue(state);
      const { send } = state.server!.environments.client.hot;
      ['/src/a.ts', '/src/b.ts'].forEach(path => queue.queueFile(path));
      queue.queueTemplate(check('/src/c.ts'));
      queue.queueTemplate(check('/src/d.ts'));
      vi.mocked(reportTemplateDiagnostics).mockReturnValueOnce(['error of c']);
      vi.advanceTimersToNextTimer();
      queue.queueFile('/src/b.ts');
      await vi.advanceTimersByTimeAsync(299);
      expect(send).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(200);
      expect(send).toHaveBeenCalledExactlyOnceWith({
        type: 'error',
        err: { message: '[TypeChecker] Type check failed\na\n\n[TypeChecker] Type check failed\nb again\n\nerror of c', stack: '', plugin: 'xaendar' }
      });

      // Shown once: the errors of the next checks are theirs alone
      vi.mocked(collectFileDiagnostics).mockReturnValue([]);
      queue.queueFile('/src/a.ts');
      await vi.runAllTimersAsync();
      expect(send).toHaveBeenCalledOnce();
    });

    it('forgets the errors of a file corrected before the end, and of a template whose shim is gone', async () => {
      const state = createState();
      vi.mocked(collectFileDiagnostics).mockImplementationOnce(() => {
        elapsed += 30;
        return ['diagnostic'] as never;
      });
      const queue = new TypeCheckQueue(state);
      queue.queueFile('/src/a.ts');
      queue.queueFile('/src/b.ts');
      vi.advanceTimersToNextTimer();
      expect(state.logError).toHaveBeenCalledOnce();
      queue.queueFile('/src/a.ts');
      await vi.runAllTimersAsync();

      expect(state.server!.environments.client.hot.send).not.toHaveBeenCalled();
    });

    it('checks nothing more once cancelled between two slices, and shows no error', async () => {
      const state = createState();
      const queue = await runFirstSlice(state);
      queue.cancel();
      await vi.runAllTimersAsync();

      expect(events).toEqual(['/src/a.ts', '/src/b.ts']);
      expect(state.server!.environments.client.hot.send).not.toHaveBeenCalled();
    });
  });

  it('logs the errors of the files and of the templates, showing them all in the overlay of Vite', async () => {
    const state = createState();
    vi.mocked(collectFileDiagnostics).mockReturnValueOnce(['diagnostic'] as never);
    vi.mocked(reportTemplateDiagnostics).mockReturnValueOnce(['template error']);
    const queue = new TypeCheckQueue(state);
    queue.queueFile('/src/util.ts');
    queue.queueTemplate(check('/src/a.ts'));

    await vi.runAllTimersAsync();

    expect(formatTypeDiagnostics).toHaveBeenCalledWith(['diagnostic']);
    expect(state.logError).toHaveBeenCalledWith('', '[TypeChecker] Type check failed\nformatted');
    expect(state.server!.environments.client.hot.send).toHaveBeenCalledWith({
      type: 'error',
      err: { message: '[TypeChecker] Type check failed\nformatted\n\ntemplate error', stack: '', plugin: 'xaendar' }
    });
  });

  it('shows nothing in the overlay without errors, and warns through the logger of the dev server', async () => {
    const state = createState();
    const queue = new TypeCheckQueue(state);
    queue.queueTemplate(check('/src/a.ts'));

    await vi.runAllTimersAsync();
    vi.mocked(reportTemplateDiagnostics).mock.calls[0][0]('an event');

    expect(state.server!.config.logger.warn).toHaveBeenCalledWith('[plugin xaendar] an event');
    expect(state.server!.environments.client.hot.send).not.toHaveBeenCalled();
  });

  it('watches and registers the files each template depends on, its component excluded', async () => {
    const state = createState();
    vi.mocked(collectProjectDependencies).mockReturnValueOnce(['/src/a.ts', '/src/value.type.ts']);
    const queue = new TypeCheckQueue(state);
    queue.queueTemplate(check('/src/a.ts'));

    await vi.runAllTimersAsync();

    expect(collectProjectDependencies).toHaveBeenCalledWith(PROGRAM, '/src/a.ts.__typecheck__.ts', state.compilerOptions);
    expect(state.server!.watcher.add).toHaveBeenCalledExactlyOnceWith('/src/value.type.ts');
    expect(registerDependency).toHaveBeenCalledExactlyOnceWith('/src/value.type.ts', '/src/a.ts');
  });

  it('passes over the template of a shim removed since its check was queued, checking the others', async () => {
    const state = createState();
    PROGRAM.getSourceFile.mockReturnValueOnce(undefined);
    const queue = new TypeCheckQueue(state);
    queue.queueTemplate(check('/src/a.ts'));
    queue.queueTemplate(check('/src/b.ts'));

    await vi.runAllTimersAsync();

    expect(PROGRAM.getSourceFile.mock.calls).toEqual([['/src/a.ts.__typecheck__.ts'], ['/src/b.ts.__typecheck__.ts']]);
    expect(vi.mocked(reportTemplateDiagnostics).mock.calls.map(([, , , templateCheck]) => templateCheck.componentPath)).toEqual(['/src/b.ts']);
    expect(collectProjectDependencies).toHaveBeenCalledExactlyOnceWith(PROGRAM, '/src/b.ts.__typecheck__.ts', state.compilerOptions);
    expect(state.logError).not.toHaveBeenCalled();
  });

  it('reports to the console without a dev server', async () => {
    const state = createState(false);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.mocked(collectProjectDependencies).mockReturnValueOnce(['/src/value.type.ts']);
    vi.mocked(reportTemplateDiagnostics).mockReturnValueOnce(['template error']);
    const queue = new TypeCheckQueue(state);
    queue.queueTemplate(check('/src/a.ts'));

    await vi.runAllTimersAsync();
    vi.mocked(reportTemplateDiagnostics).mock.calls[0][0]('an event');

    expect(warn).toHaveBeenCalledWith('[plugin xaendar] an event');
    expect(registerDependency).toHaveBeenCalledWith('/src/value.type.ts', '/src/a.ts');
    warn.mockRestore();
  });

  it('logs an error of the type-check itself, never throwing it', () => {
    const state = createState();
    const error = new Error('boom');
    vi.mocked(getLanguageService).mockImplementation(() => {
      throw error;
    });
    const queue = new TypeCheckQueue(state);
    queue.queueFile('/src/util.ts');

    expect(() => vi.runAllTimers()).not.toThrow();
    expect(state.logError).toHaveBeenCalledWith(error, 'Failed to type-check');
  });

  it('drops the checks queued once cancelled', async () => {
    const queue = new TypeCheckQueue(createState());
    queue.queueFile('/src/util.ts');
    queue.cancel();
    await vi.runAllTimersAsync();

    expect(collectFileDiagnostics).not.toHaveBeenCalled();
    expect(reportTemplateDiagnostics).not.toHaveBeenCalled();
  });
});
