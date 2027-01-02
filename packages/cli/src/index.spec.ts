import type { Command } from 'commander';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:fs', () => ({
  readFileSync: vi.fn()
}));

const programMock = {
  name: vi.fn().mockReturnThis(),
  description: vi.fn().mockReturnThis(),
  version: vi.fn().mockReturnThis(),
  addCommand: vi.fn().mockReturnThis(),
  parseAsync: vi.fn()
};

vi.mock('commander', () => ({
  program: programMock
}));

/**
 * The names of the commands, in the order the help lists them.
 */
const COMMANDS = ['generate', 'add', 'new', 'start', 'build', 'prerender', 'preview', 'test', 'extract-i18n', 'import-i18n', 'language-server', 'update'];

/**
 * The commands created, each one once its module is loaded.
 */
const loaded = new Array<string>();

/**
 * Stands for a command.
 *
 * @param name - The name of the command.
 * @returns What the program is given.
 */
function createCommand(name: string): string {
  loaded.push(name);
  return `${name}-command`;
}

vi.mock('./commands/generate/generate.command', () => ({ generateCommand: () => createCommand('generate') }));

vi.mock('./commands/add/add.command', () => ({ addCommand: () => createCommand('add') }));

vi.mock('./commands/new/new.command', () => ({ newCommand: () => createCommand('new') }));

vi.mock('./commands/start/start.command', () => ({ startCommand: () => createCommand('start') }));

vi.mock('./commands/build/build.command', () => ({ buildCommand: () => createCommand('build') }));

vi.mock('./commands/prerender/prerender.command', () => ({ prerenderCommand: () => createCommand('prerender') }));

vi.mock('./commands/preview/preview.command', () => ({ previewCommand: () => createCommand('preview') }));

vi.mock('./commands/test/test.command', () => ({ testCommand: () => createCommand('test') }));

vi.mock('./commands/extract-i18n/extract-i18n.command', () => ({ extractI18nCommand: () => createCommand('extract-i18n') }));

vi.mock('./commands/import-i18n/import-i18n.command', () => ({ importI18nCommand: () => createCommand('import-i18n') }));

vi.mock('./commands/language-server/language-server.command', () => ({ languageServerCommand: () => createCommand('language-server') }));

vi.mock('./commands/update/update.command', () => ({ updateCommand: () => createCommand('update') }));

const findProjectCliMock = vi.fn<(current: string) => string | undefined>();

vi.mock('./utils/project-cli/project-cli.utils', () => ({
  findProjectCli: findProjectCliMock
}));

const handleCommandFailureMock = vi.fn();

vi.mock('./utils/command-failure/command-failure.utils', () => ({
  handleCommandFailure: handleCommandFailureMock
}));

/**
 * Runs the CLI with some arguments, until the command ends.
 *
 * @param args - The arguments.
 */
async function run(...args: string[]): Promise<void> {
  vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'xd', ...args]);
  vi.resetModules();
  await import('./index');
  await vi.waitFor(() => expect(programMock.parseAsync.mock.calls.length + handleCommandFailureMock.mock.calls.length).toBeGreaterThan(0));
}

beforeEach(() => {
  vi.clearAllMocks();
  loaded.length = 0;
  programMock.parseAsync.mockResolvedValue(undefined);
  vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ version: '1.2.3' }));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('CLI entry point', () => {
  it('reads the version from package.json and configures the program, loading no command to print it', async () => {
    await run('--version');

    expect(programMock.name).toHaveBeenCalledWith('xd');
    expect(programMock.description).toHaveBeenCalledWith('Xaendar CLI');
    expect(programMock.version).toHaveBeenCalledWith('1.2.3');
    expect(programMock.parseAsync).toHaveBeenCalledExactlyOnceWith();
    expect(loaded).toEqual([]);

    vi.clearAllMocks();
    await run('-V');
    expect(loaded).toEqual([]);
  });

  it('loads the command asked alone', async () => {
    await run('new', '--help');

    expect(loaded).toEqual(['new']);
    expect(programMock.addCommand).toHaveBeenCalledExactlyOnceWith('new-command');
    expect(programMock.parseAsync).toHaveBeenCalledOnce();
  });

  it.each([
    ['the help', ['--help']],
    ['the help of a command asked with help', ['help', 'new']],
    ['no command', []],
    ['an unknown command', ['buidl']]
  ])('registers every command for %s, in order', async (_description, args) => {
    await run(...args);

    expect(programMock.addCommand.mock.calls.map(([command]) => command)).toEqual(COMMANDS.map(name => `${name}-command`));
  });

  it('gives the error of a command to what handles it', async () => {
    const failure = new Error('failure');
    programMock.parseAsync.mockRejectedValue(failure);
    await run('build');

    await vi.waitFor(() => expect(handleCommandFailureMock).toHaveBeenCalledExactlyOnceWith(failure));
  });

  it('leaves the command to the CLI of the project, when it has one of its own, loading none', async () => {
    findProjectCliMock.mockReturnValueOnce(resolve(import.meta.dirname, 'types/xaendar-config.type.ts'));
    vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'xd', 'build']);
    vi.resetModules();
    await import('./index');

    expect(findProjectCliMock).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/index\.ts$/));
    expect(programMock.parseAsync).not.toHaveBeenCalled();
    expect(loaded).toEqual([]);
  });

  it('never leaves update to the CLI of the project, which it replaces', async () => {
    await run('update');

    expect(findProjectCliMock).not.toHaveBeenCalled();
    expect(programMock.parseAsync).toHaveBeenCalledOnce();
  });

  it('knows every command by the names it declares', async () => {
    vi.doUnmock('commander');
    vi.resetModules();
    const declared = new Array<[name: string, command: string]>();
    for (const name of COMMANDS) {
      const module = await vi.importActual<Record<string, () => Command>>(`./commands/${name}/${name}.command`);
      const factory = Object.keys(module).find(key => key.toLowerCase() === `${name.replaceAll('-', '')}command`)!;
      const command = module[factory]();
      declared.push(...[command.name(), ...command.aliases()].map((given): [string, string] => [given, name]));
    }
    vi.doMock('commander', () => ({ program: programMock }));

    for (const [name, command] of declared) {
      vi.clearAllMocks();
      loaded.length = 0;
      await run(name);
      expect(loaded, name).toEqual([command]);
    }
  });
});
