import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../utils/build-project/build-project.utils', () => ({
  buildLocales: vi.fn()
}));

vi.mock('../../utils/build-libraries/build-libraries.utils', () => ({
  buildLibraries: vi.fn()
}));

vi.mock('../../utils/xaendar-config/xaendar-config.utils', async importOriginal => ({
  ...await importOriginal<typeof import('../../utils/xaendar-config/xaendar-config.utils')>(),
  enterProject: vi.fn()
}));

import { XaendarPluginError } from '@xaendar/build-tools';
import { buildLibraries } from '../../utils/build-libraries/build-libraries.utils';
import { buildLocales } from '../../utils/build-project/build-project.utils';
import { enterProject } from '../../utils/xaendar-config/xaendar-config.utils';
import { buildCommand } from './build.command';

/**
 * A workspace with a library.
 */
const WORKSPACE = { dir: '/ws', configPath: '/ws/xaendar.json', config: { libs: { '@acme/ui': { root: 'libraries/ui' } } } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(enterProject).mockReturnValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('buildCommand()', () => {
  it('registers the "build" command with its "b" alias', () => {
    const command = buildCommand();

    expect(command.name()).toBe('build');
    expect(command.aliases()).toContain('b');
  });

  it('builds the project', async () => {
    vi.mocked(enterProject).mockReturnValue({ dir: '/app', configPath: '/app/xaendar.json', config: {} });

    await buildCommand().parseAsync([], { from: 'user' });

    expect(buildLocales).toHaveBeenCalledExactlyOnceWith(undefined, undefined);
    expect(buildLibraries).not.toHaveBeenCalled();
  });

  it('builds the project when its libs declare no library, the last one removed', async () => {
    vi.mocked(enterProject).mockReturnValue({ dir: '/app', configPath: '/app/xaendar.json', config: { libs: {} } });

    await buildCommand().parseAsync([], { from: 'user' });

    expect(buildLocales).toHaveBeenCalledExactlyOnceWith(undefined, undefined);
    expect(buildLibraries).not.toHaveBeenCalled();
  });

  it('asks for the report of the components with --static-report', async () => {
    await buildCommand().parseAsync(['--static-report'], { from: 'user' });

    expect(buildLocales).toHaveBeenCalledExactlyOnceWith(true, undefined);
  });

  it('builds one language of the project with --locale', async () => {
    await buildCommand().parseAsync(['--locale', 'it'], { from: 'user' });

    expect(buildLocales).toHaveBeenCalledExactlyOnceWith(undefined, 'it');
  });

  it('exits on a language asked for in a workspace, which builds its libraries in none', async () => {
    vi.mocked(enterProject).mockReturnValue(WORKSPACE);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(buildCommand().parseAsync(['--locale', 'it'], { from: 'user' })).rejects.toThrow('process.exit');
    expect(error).toHaveBeenCalledWith('✖  --locale it builds a project in one of its languages: the libraries of a workspace are built in none.');
    expect(buildLibraries).not.toHaveBeenCalled();
  });

  it('builds the libraries of a workspace, or the one named', async () => {
    vi.mocked(enterProject).mockReturnValue(WORKSPACE);

    await buildCommand().parseAsync([], { from: 'user' });
    await buildCommand().parseAsync(['ui'], { from: 'user' });

    expect(vi.mocked(buildLibraries).mock.calls).toEqual([[WORKSPACE, undefined], [WORKSPACE, 'ui']]);
    expect(buildLocales).not.toHaveBeenCalled();
  });

  it('prints what keeps the libraries from being built, such as an extension that cannot be loaded, as the error of the command', async () => {
    vi.mocked(enterProject).mockReturnValue(WORKSPACE);
    vi.mocked(buildLibraries).mockRejectedValueOnce(new XaendarPluginError('Cannot load the extension ./missing.mjs'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await buildCommand().parseAsync([], { from: 'user' });

    expect(error).toHaveBeenCalledExactlyOnceWith('✖  Cannot load the extension ./missing.mjs');
    expect(process.exitCode).toBe(1);
    process.exitCode = undefined;
  });

  it('exits on a library named outside of a workspace', async () => {
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(buildCommand().parseAsync(['ui'], { from: 'user' })).rejects.toThrow('process.exit');
    expect(error).toHaveBeenCalledWith(`✖  No workspace holds ${process.cwd()}: xd build ui builds a library of a workspace.`);
    expect(buildLocales).not.toHaveBeenCalled();
  });
});
