import { readFileSync } from 'node:fs';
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
const testCommandMock = vi.fn();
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

vi.mock('./commands/prerender/prerender.command', () => ({
  prerenderCommand: prerenderCommandMock
}));

vi.mock('./commands/start/start.command', () => ({
  startCommand: startCommandMock
}));

vi.mock('./commands/test/test.command', () => ({
  testCommand: testCommandMock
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
  testCommandMock.mockReturnValue('test-command');
});

describe('CLI entry point', () => {
  it('reads the version from package.json and configures the program', async () => {
    await vi.resetModules();
    await import('./index');

    expect(programMock.name).toHaveBeenCalledWith('xd');
    expect(programMock.description).toHaveBeenCalledWith('Xaendar CLI');
    expect(programMock.version).toHaveBeenCalledWith('1.2.3');
  });

  it('registers the generate, add, new, start, build, prerender and test commands', async () => {
    await vi.resetModules();
    await import('./index');

    expect(programMock.addCommand).toHaveBeenCalledWith('generate-command');
    expect(programMock.addCommand).toHaveBeenCalledWith('add-command');
    expect(programMock.addCommand).toHaveBeenCalledWith('new-command');
    expect(programMock.addCommand).toHaveBeenCalledWith('start-command');
    expect(programMock.addCommand).toHaveBeenCalledWith('build-command');
    expect(programMock.addCommand).toHaveBeenCalledWith('prerender-command');
    expect(programMock.addCommand).toHaveBeenCalledWith('test-command');
  });

  it('parses the process arguments, waiting for the command', async () => {
    await vi.resetModules();
    await import('./index');

    expect(programMock.parseAsync).toHaveBeenCalledExactlyOnceWith();
    expect(catchMock).toHaveBeenCalledExactlyOnceWith(expect.any(Function));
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
