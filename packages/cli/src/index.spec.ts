import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:fs', () => ({
  readFileSync: vi.fn()
}));

const generateCommandMock = vi.fn();
const addCommandMock = vi.fn();
const newCommandMock = vi.fn();
const startCommandMock = vi.fn();
const buildCommandMock = vi.fn();
const prerenderCommandMock = vi.fn();
const previewCommandMock = vi.fn();
const testCommandMock = vi.fn();
const extractI18nCommandMock = vi.fn();
const importI18nCommandMock = vi.fn();
const updateCommandMock = vi.fn();
const catchMock = vi.fn();
const programMock = {
  name: vi.fn().mockReturnThis(),
  description: vi.fn().mockReturnThis(),
  version: vi.fn().mockReturnThis(),
  addCommand: vi.fn().mockReturnThis(),
  // The promise of the parse, of which the entry point only handles the rejection
  parseAsync: vi.fn(() => ({ catch: catchMock }))
};

vi.mock('commander', () => ({
  program: programMock
}));

vi.mock('./commands/generate/generate.command', () => ({
  generateCommand: generateCommandMock
}));

vi.mock('./commands/add/add.command', () => ({
  addCommand: addCommandMock
}));

vi.mock('./commands/new/new.command', () => ({
  newCommand: newCommandMock
}));

vi.mock('./commands/build/build.command', () => ({
  buildCommand: buildCommandMock
}));

vi.mock('./commands/preview/preview.command', () => ({
  previewCommand: previewCommandMock
}));

vi.mock('./commands/prerender/prerender.command', () => ({
  prerenderCommand: prerenderCommandMock
}));

vi.mock('./commands/start/start.command', () => ({
  startCommand: startCommandMock
}));

vi.mock('./commands/test/test.command', () => ({
  testCommand: testCommandMock
}));

vi.mock('./commands/extract-i18n/extract-i18n.command', () => ({
  extractI18nCommand: extractI18nCommandMock
}));

vi.mock('./commands/import-i18n/import-i18n.command', () => ({
  importI18nCommand: importI18nCommandMock
}));

vi.mock('./commands/update/update.command', () => ({
  updateCommand: updateCommandMock
}));

const findProjectCliMock = vi.fn<(current: string) => string | undefined>();

vi.mock('./utils/project-cli/project-cli.utils', () => ({
  findProjectCli: findProjectCliMock
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ version: '1.2.3' }));
  generateCommandMock.mockReturnValue('generate-command');
  addCommandMock.mockReturnValue('add-command');
  newCommandMock.mockReturnValue('new-command');
  startCommandMock.mockReturnValue('start-command');
  buildCommandMock.mockReturnValue('build-command');
  prerenderCommandMock.mockReturnValue('prerender-command');
  previewCommandMock.mockReturnValue('preview-command');
  testCommandMock.mockReturnValue('test-command');
  extractI18nCommandMock.mockReturnValue('extract-i18n-command');
  importI18nCommandMock.mockReturnValue('import-i18n-command');
  updateCommandMock.mockReturnValue('update-command');
});

describe('CLI entry point', () => {
  it('reads the version from package.json and configures the program', async () => {
    await vi.resetModules();
    await import('./index');

    expect(programMock.name).toHaveBeenCalledWith('xd');
    expect(programMock.description).toHaveBeenCalledWith('Xaendar CLI');
    expect(programMock.version).toHaveBeenCalledWith('1.2.3');
  });

  it('registers the generate, add, new, start, build, prerender, preview, test, extract-i18n, import-i18n and update commands', async () => {
    await vi.resetModules();
    await import('./index');

    expect(programMock.addCommand).toHaveBeenCalledWith('generate-command');
    expect(programMock.addCommand).toHaveBeenCalledWith('add-command');
    expect(programMock.addCommand).toHaveBeenCalledWith('new-command');
    expect(programMock.addCommand).toHaveBeenCalledWith('start-command');
    expect(programMock.addCommand).toHaveBeenCalledWith('build-command');
    expect(programMock.addCommand).toHaveBeenCalledWith('prerender-command');
    expect(programMock.addCommand).toHaveBeenCalledWith('preview-command');
    expect(programMock.addCommand).toHaveBeenCalledWith('test-command');
    expect(programMock.addCommand).toHaveBeenCalledWith('extract-i18n-command');
    expect(programMock.addCommand).toHaveBeenCalledWith('import-i18n-command');
    expect(programMock.addCommand).toHaveBeenCalledWith('update-command');
  });

  it('parses the process arguments, waiting for the command', async () => {
    await vi.resetModules();
    await import('./index');

    expect(programMock.parseAsync).toHaveBeenCalledExactlyOnceWith();
    expect(catchMock).toHaveBeenCalledExactlyOnceWith(expect.any(Function));
  });

  it('leaves the command to the CLI of the project, when it has one of its own', async () => {
    findProjectCliMock.mockReturnValueOnce(resolve(import.meta.dirname, 'types/xaendar-config.type.ts'));
    await vi.resetModules();
    await import('./index');

    expect(findProjectCliMock).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/index\.ts$/));
    expect(programMock.parseAsync).not.toHaveBeenCalled();
  });

  it('never leaves update to the CLI of the project, which it replaces', async () => {
    vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'xd', 'update']);
    await vi.resetModules();
    await import('./index');

    expect(findProjectCliMock).not.toHaveBeenCalled();
    expect(programMock.parseAsync).toHaveBeenCalledOnce();
    vi.restoreAllMocks();
  });

  describe('a command that fails', () => {
    /**
     * Loads the entry point and gives what it does with the error a command fails with.
     *
     * @returns The handler of the rejection of the parse.
     */
    const loadHandler = async (): Promise<(error: unknown) => void> => {
      await vi.resetModules();
      await import('./index');
      return catchMock.mock.calls[0][0];
    };

    it('prints a failure of the file system as an error of the command, without its stack, and exits with code 1', async () => {
      const handle = await loadHandler();
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);

      handle(Object.assign(new Error('ENOENT: no such file or directory, open \'/projects/shop/tsconfig.json\''), { code: 'ENOENT', syscall: 'open' }));

      expect(error).toHaveBeenCalledExactlyOnceWith('✖  ENOENT: no such file or directory, open \'/projects/shop/tsconfig.json\'');
      expect(exit).toHaveBeenCalledExactlyOnceWith(1);
      error.mockRestore();
      exit.mockRestore();
    });

    it.each([
      ['a folder that may not be created', 'EACCES: permission denied, mkdir \'/projects/shop\'', { code: 'EACCES', syscall: 'mkdir' }],
      ['a folder that may not be listed', 'EACCES: permission denied, scandir \'/projects/shop\'', { code: 'EACCES', syscall: 'scandir' }],
      ['a folder read as a file, which names no path', 'EISDIR: illegal operation on a directory, read', { code: 'EISDIR', syscall: 'read' }],
      ['a file written on a full disk, which names no path', 'ENOSPC: no space left on device, write', { code: 'ENOSPC', syscall: 'write' }],
      ['a file written past the largest size the file system takes', 'EFBIG: file too large, write', { code: 'EFBIG', syscall: 'write' }],
      ['a file read from a failing disk', 'EIO: i/o error, read', { code: 'EIO', syscall: 'read' }],
      ['a working folder removed since the shell entered it', 'ENOENT: no such file or directory, uv_cwd', { code: 'ENOENT', syscall: 'uv_cwd' }],
      ['the folder of the project that cannot be entered', 'ENOENT: no such file or directory, chdir \'/projects/shop/src\' -> \'/projects/shop\'', { code: 'ENOENT', syscall: 'chdir', path: '/projects/shop/src', dest: '/projects/shop' }]
    ])('prints %s as a failure of the file system', async (_description, message, fields) => {
      const handle = await loadHandler();
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);

      handle(Object.assign(new Error(message), fields));

      expect(error).toHaveBeenCalledExactlyOnceWith(`✖  ${message}`);
      expect(exit).toHaveBeenCalledExactlyOnceWith(1);
      error.mockRestore();
      exit.mockRestore();
    });

    it.each([
      ['a program that cannot be started', 'spawnSync git-not-installed ENOENT', { code: 'ENOENT', syscall: 'spawnSync git-not-installed', path: 'git-not-installed', spawnargs: ['rev-parse'] }],
      ['a program that cannot be started, awaited', 'spawn git ENOENT', { code: 'ENOENT', syscall: 'spawn git', path: 'git' }],
      ['a host that cannot be resolved', 'getaddrinfo ENOTFOUND dev.no-such-host.invalid', { code: 'ENOTFOUND', syscall: 'getaddrinfo', hostname: 'dev.no-such-host.invalid' }],
      ['a connection refused', 'connect ECONNREFUSED 127.0.0.1:1', { code: 'ECONNREFUSED', syscall: 'connect', address: '127.0.0.1' }],
      ['a port in use', 'listen EADDRINUSE: address already in use :::4200', { code: 'EADDRINUSE', syscall: 'listen', port: 4200 }],
      ['a connection reset', 'read ECONNRESET', { code: 'ECONNRESET', syscall: 'read' }],
      ['a connection closed while written', 'write EPIPE', { code: 'EPIPE', syscall: 'write' }],
      ['a program started from a working folder through a file', 'spawnSync git ENOTDIR', { code: 'ENOTDIR', syscall: 'spawnSync git', path: 'git', spawnargs: ['rev-parse'] }]
    ])('throws %s with its stack, although it names a system call: no failure of the file system', async (_description, message, fields) => {
      const handle = await loadHandler();
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const failure = Object.assign(new Error(message), fields);

      expect(() => handle(failure)).toThrow(failure);
      expect(error).not.toHaveBeenCalled();
      error.mockRestore();
    });

    it('throws any other error, a defect, with its stack', async () => {
      const handle = await loadHandler();
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const defect = new TypeError('Cannot read properties of undefined');
      const coded = Object.assign(new Error('Command failed: npm i'), { code: 'ERR_CHILD_PROCESS' });

      expect(() => handle(defect)).toThrow(defect);
      expect(() => handle(coded)).toThrow(coded);
      expect(() => handle('text')).toThrow('text');
      expect(error).not.toHaveBeenCalled();
      error.mockRestore();
    });
  });
});
