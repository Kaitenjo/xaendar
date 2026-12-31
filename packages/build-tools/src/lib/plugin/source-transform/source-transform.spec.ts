import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../utils/module-check/module-check.utils', () => ({ checkProjectModule: vi.fn() }));
vi.mock('../../utils/module-transform/module-transform.utils', () => ({ transformModules: vi.fn() }));

import { CLIENT_STRATEGY, SERVER_STRATEGY } from '../../costants/plugin-strategies';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { checkProjectModule } from '../../utils/module-check/module-check.utils';
import { transformModules } from '../../utils/module-transform/module-transform.utils';
import { createSourceTransformHook } from './source-transform';

const PATH = '/src/foo/util.ts';
const REWRITE = { code: 'const a = 2;', map: { version: 3, sources: [PATH], names: [], mappings: 'AAAA' } };

const createState = (state: object = {}) => ({ strategies: { client: CLIENT_STRATEGY, server: SERVER_STRATEGY }, ...state }) as unknown as XaendarPluginState;

/**
 * Runs the hook on a module, in the environment of the browser or of the server.
 *
 * @param state - The state of the plugin.
 * @param consumer - The environment.
 * @returns What the hook returned, or threw, with the context it was called with.
 */
function run(state: XaendarPluginState = createState(), consumer: 'client' | 'server' = 'client') {
  const context = { warn: vi.fn(), error: vi.fn((error: unknown) => { throw error; }), environment: { config: { consumer } } };
  const transform = () => createSourceTransformHook(state).call(context as never, 'const a = 1;', PATH, {} as never);
  return { context, transform };
}

beforeEach(() => {
  vi.mocked(checkProjectModule).mockReset();
  vi.mocked(transformModules).mockReset();
});

describe('createSourceTransformHook()', () => {
  it('gives the extensions the module, and leaves it when they do not change it', () => {
    const state = createState({ i18nRuntime: { messageModules: new Set() } });

    expect(run(state).transform()).toBeUndefined();
    expect(checkProjectModule).toHaveBeenCalledWith(state, 'const a = 1;', PATH, expect.any(Function));
    expect(transformModules).toHaveBeenCalledWith(state, 'const a = 1;', PATH, expect.any(Function));
    expect(state.i18nRuntime!.messageModules.size).toBe(0);
  });

  it('gives the plugins after it what the extensions wrote, with its map', () => {
    vi.mocked(transformModules).mockReturnValue(REWRITE as never);

    expect(run().transform()).toBe(REWRITE);
  });

  it.each(['i18nRuntime', 'i18nLocale'] as const)('registers a module with messages, written or checked with the catalogs the dev server follows (%s)', key => {
    vi.mocked(transformModules).mockReturnValue(REWRITE as never);
    const state = createState({ [key]: { messageModules: new Set() } });
    run(state).transform();

    expect([...state[key]!.messageModules]).toEqual([PATH]);
  });

  it('shows the warnings of the checks in every environment, which are given once, and the ones of the transforms from the one of the browser', () => {
    for (const consumer of ['client', 'server'] as const) {
      const { context, transform } = run(createState(), consumer);
      transform();
      vi.mocked(checkProjectModule).mock.lastCall![3]('checked');
      vi.mocked(transformModules).mock.lastCall![3]('transformed');

      expect(context.warn.mock.calls).toEqual(consumer === 'client' ? [['checked'], ['transformed']] : [['checked']]);
    }
  });

  it('fails with what the checks say, for the overlay, transforming nothing', () => {
    const failure = { message: 'wrong', id: PATH, loc: { file: PATH, line: 1, column: 0 } };
    vi.mocked(checkProjectModule).mockReturnValue(failure);

    expect(run().transform).toThrow(expect.objectContaining(failure));
    expect(transformModules).not.toHaveBeenCalled();
  });

  it('writes as escapes the control characters of a translation, which the terminal would run', () => {
    vi.mocked(checkProjectModule).mockReturnValueOnce({ message: 'Ciao \u001b[2J', id: PATH });
    expect(run().transform).toThrow(expect.objectContaining({ message: 'Ciao \\u001b[2J', id: PATH }));

    vi.mocked(transformModules).mockImplementationOnce(() => { throw new Error('Ciao \u0007'); });
    const { context, transform } = run();
    expect(transform).toThrow();
    expect(context.error).toHaveBeenCalledExactlyOnceWith('Ciao \\u0007');

    vi.mocked(transformModules).mockReset();
    transform();
    vi.mocked(checkProjectModule).mock.lastCall![3]('checked\b');
    vi.mocked(transformModules).mock.lastCall![3]('transformed\b');
    expect(context.warn.mock.calls).toEqual([['checked\\u0008'], ['transformed\\u0008']]);
  });

  it('fails with the error of a transform, which names the file', () => {
    vi.mocked(transformModules).mockImplementation(() => { throw new Error(`${PATH}\n[Ln 1, Col 1] - Bad msg\n ---> msg`); });
    const { context, transform } = run();

    expect(transform).toThrow();
    expect(context.error).toHaveBeenCalledExactlyOnceWith(`${PATH}\n[Ln 1, Col 1] - Bad msg\n ---> msg`);
  });
});
