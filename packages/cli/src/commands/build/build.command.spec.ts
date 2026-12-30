import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';

vi.mock('../../utils/build-project/build-project.utils', () => ({
  buildLocales: vi.fn(async () => true)
}));

vi.mock('../../utils/build-libraries/build-libraries.utils', () => ({
  assertOutDirsApart: vi.fn(),
  buildLibraries: vi.fn()
}));

vi.mock('../../utils/xaendar-config/xaendar-config.utils', async importOriginal => {
  const enterProject = vi.fn();
  return {
    ...await importOriginal<typeof import('../../utils/xaendar-config/xaendar-config.utils')>(),
    enterProject,
    // The same project, whatever is built
    enterApplication: () => enterProject()
  };
});

import { XaendarPluginError } from '@xaendar/build-tools';
import { assertOutDirsApart, buildLibraries } from '../../utils/build-libraries/build-libraries.utils';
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

/**
 * Makes `process.exit` throw instead of ending the run, and keeps what the command prints as its error.
 *
 * @returns The spy of `console.error`.
 */
function mockExit(): MockInstance {
  vi.spyOn(process, 'exit').mockImplementation(() => {
    throw new Error('process.exit');
  });
  return vi.spyOn(console, 'error').mockImplementation(() => undefined);
}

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

  it.each([[['ui', '--locale', 'it']], [['--libs', '--locale', 'it']]])('exits on a language asked for the libraries alone, which are built in none: %j', async args => {
    vi.mocked(enterProject).mockReturnValue(WORKSPACE);
    const error = mockExit();

    await expect(buildCommand().parseAsync(args, { from: 'user' })).rejects.toThrow('process.exit');
    expect(error).toHaveBeenCalledWith('✖  --locale it builds the application in one of its languages: the libraries of a workspace are built in none.');
    expect(buildLibraries).not.toHaveBeenCalled();
  });

  it('builds the application of a workspace, whose build empties the folder holding the ones of the libraries, then the libraries', async () => {
    vi.mocked(enterProject).mockReturnValue(WORKSPACE);

    await buildCommand().parseAsync(['--locale', 'it'], { from: 'user' });

    expect(assertOutDirsApart).toHaveBeenCalledExactlyOnceWith(WORKSPACE, true);
    expect(buildLocales).toHaveBeenCalledExactlyOnceWith(undefined, 'it');
    expect(buildLibraries).toHaveBeenCalledExactlyOnceWith(WORKSPACE, undefined);
    expect(vi.mocked(assertOutDirsApart).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(buildLocales).mock.invocationCallOrder[0]);
    expect(vi.mocked(buildLocales).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(buildLibraries).mock.invocationCallOrder[0]);
  });

  it('does not build the libraries when the application is not built, its error printed', async () => {
    vi.mocked(enterProject).mockReturnValue(WORKSPACE);
    vi.mocked(buildLocales).mockResolvedValueOnce(false);

    await buildCommand().parseAsync([], { from: 'user' });

    expect(buildLibraries).not.toHaveBeenCalled();
  });

  it('builds the application of a workspace alone with --app', async () => {
    vi.mocked(enterProject).mockReturnValue(WORKSPACE);

    await buildCommand().parseAsync(['--app'], { from: 'user' });

    expect(buildLocales).toHaveBeenCalledOnce();
    expect(assertOutDirsApart).not.toHaveBeenCalled();
    expect(buildLibraries).not.toHaveBeenCalled();
  });

  it('builds the libraries of a workspace alone with --libs, or the one named', async () => {
    vi.mocked(enterProject).mockReturnValue(WORKSPACE);

    await buildCommand().parseAsync(['--libs'], { from: 'user' });
    await buildCommand().parseAsync(['ui'], { from: 'user' });

    expect(vi.mocked(assertOutDirsApart).mock.calls).toEqual([[WORKSPACE, false], [WORKSPACE, false]]);
    expect(vi.mocked(buildLibraries).mock.calls).toEqual([[WORKSPACE, undefined], [WORKSPACE, 'ui']]);
    expect(buildLocales).not.toHaveBeenCalled();
  });

  it('exits on a library named with --app', async () => {
    vi.mocked(enterProject).mockReturnValue(WORKSPACE);
    const error = mockExit();

    await expect(buildCommand().parseAsync(['ui', '--app'], { from: 'user' })).rejects.toThrow('process.exit');
    expect(error).toHaveBeenCalledWith('✖  xd build ui --app asks for a library and for the application alone: leave out one of them.');
    expect(buildLocales).not.toHaveBeenCalled();
    expect(buildLibraries).not.toHaveBeenCalled();
  });

  it('refuses --app and --libs together', async () => {
    const command = buildCommand().exitOverride().configureOutput({ writeErr: () => undefined });

    await expect(command.parseAsync(['--app', '--libs'], { from: 'user' })).rejects.toThrow('cannot be used with option');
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

  it.each([
    ['ui', 'builds a library'],
    ['--libs', 'builds the libraries']
  ])('exits outside of a workspace when asked for %s', async (argument, what) => {
    const error = mockExit();

    await expect(buildCommand().parseAsync([argument], { from: 'user' })).rejects.toThrow('process.exit');
    expect(error).toHaveBeenCalledWith(`✖  No workspace holds ${process.cwd()}: xd build ${argument} ${what} of a workspace.`);
    expect(buildLocales).not.toHaveBeenCalled();
  });
});
