import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:fs', () => ({
  existsSync: vi.fn(),
  mkdirSync: vi.fn(),
  readdirSync: vi.fn(),
  statSync: vi.fn(),
  writeFileSync: vi.fn()
}));

vi.mock('../../commands/generate/component/component.command', () => ({
  generateComponent: vi.fn()
}));

vi.mock('../../commands/new/prompt-style/prompt-style', () => ({
  promptStyle: vi.fn()
}));

import { generateComponent } from '../../commands/generate/component/component.command';
import { promptStyle } from '../../commands/new/prompt-style/prompt-style';
import { checkProjectDirectory, createFiles, createProjectDirectory, resolveStyle } from './scaffold.utils';

const isTTY = process.stdin.isTTY;

beforeEach(() => {
  vi.clearAllMocks();
  process.stdin.isTTY = false;
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(() => {
  process.stdin.isTTY = isTTY;
});

/**
 * Makes `process.exit` throw, so that a spec sees where the process stops, and silences the errors it prints.
 *
 * @returns The spy of `console.error`.
 */
function stopOnExit() {
  vi.spyOn(process, 'exit').mockImplementation(() => {
    throw new Error('process.exit');
  });
  return vi.spyOn(console, 'error').mockImplementation(() => undefined);
}

describe('resolveStyle()', () => {
  it('takes the style given, asks it on a terminal, and uses css without one', async () => {
    vi.mocked(promptStyle).mockResolvedValue('less');

    expect(await resolveStyle('scss')).toBe('scss');
    expect(await resolveStyle(undefined)).toBe('css');
    process.stdin.isTTY = true;
    expect(await resolveStyle(undefined)).toBe('less');
  });

  it('exits on a style that is not supported', async () => {
    const error = stopOnExit();

    await expect(resolveStyle('styl')).rejects.toThrow('process.exit');
    expect(error).toHaveBeenCalledWith(expect.stringContaining('Invalid style option: styl'));
  });
});

describe('checkProjectDirectory()', () => {
  const folder = { isDirectory: () => true } as ReturnType<typeof statSync>;

  it('accepts a missing folder, whose closest existing parent is a folder, and an empty one', () => {
    vi.mocked(existsSync).mockImplementation(path => path === resolve('/projects'));
    vi.mocked(statSync).mockReturnValue(folder);
    checkProjectDirectory(resolve('/projects/apps/shop'));
    vi.mocked(existsSync).mockReturnValue(true);
    vi.mocked(readdirSync).mockReturnValue([]);
    checkProjectDirectory(resolve('/projects/empty'));

    expect(statSync).toHaveBeenNthCalledWith(1, resolve('/projects'), { throwIfNoEntry: false });
    expect(statSync).toHaveBeenNthCalledWith(2, resolve('/projects/empty'), { throwIfNoEntry: false });
    expect(readdirSync).toHaveBeenCalledExactlyOnceWith(resolve('/projects/empty'));
    expect(mkdirSync).not.toHaveBeenCalled();
  });

  it('exits on a folder that is not empty', () => {
    const error = stopOnExit();
    vi.mocked(existsSync).mockReturnValue(true);
    vi.mocked(statSync).mockReturnValue(folder);
    vi.mocked(readdirSync).mockReturnValue(['file.txt'] as unknown as ReturnType<typeof readdirSync>);

    expect(() => checkProjectDirectory('/projects/app')).toThrow('process.exit');
    expect(error).toHaveBeenCalledWith('✖  Cannot create project: target directory is not empty: /projects/app');
  });

  it('exits when the folder, or the closest of its parents that exists, is a file', () => {
    const error = stopOnExit();
    vi.mocked(statSync).mockReturnValue({ isDirectory: () => false } as ReturnType<typeof statSync>);
    vi.mocked(existsSync).mockReturnValue(true);

    expect(() => checkProjectDirectory(resolve('/projects/app'))).toThrow('process.exit');
    vi.mocked(existsSync).mockImplementation(path => path === resolve('/projects/notes.txt'));
    expect(() => checkProjectDirectory(resolve('/projects/notes.txt/app'))).toThrow('process.exit');
    expect(error).toHaveBeenNthCalledWith(1, `✖  Cannot create project: ${resolve('/projects/app')} is not a directory`);
    expect(error).toHaveBeenNthCalledWith(2, `✖  Cannot create project: ${resolve('/projects/notes.txt')} is not a directory`);
    expect(readdirSync).not.toHaveBeenCalled();
  });

  it('exits when no parent of the folder exists, not even the root of its drive', () => {
    const error = stopOnExit();
    vi.mocked(existsSync).mockReturnValue(false);
    vi.mocked(statSync).mockReturnValue(undefined);
    const root = resolve('/');

    expect(() => checkProjectDirectory(resolve('/projects/app'))).toThrow('process.exit');
    expect(statSync).toHaveBeenCalledExactlyOnceWith(root, { throwIfNoEntry: false });
    expect(error).toHaveBeenCalledWith(`✖  Cannot create project: ${root} is not a directory`);
  });
});

describe('createProjectDirectory()', () => {
  it('creates the folder with its missing parents', () => {
    createProjectDirectory('/projects/apps/shop');

    expect(mkdirSync).toHaveBeenCalledExactlyOnceWith('/projects/apps/shop', { recursive: true });
  });
});

describe('createFiles()', () => {
  it('writes the files, creates the directories with their children and generates the components', () => {
    createFiles([
      { type: 'file', name: 'package.json', content: '{}' },
      { type: 'directory', name: 'src', children: [{ type: 'generateComponent', name: 'app-root' }] },
      { type: 'directory', name: 'public' }
    ], 'C:/projects/app', 'scss');

    expect(writeFileSync).toHaveBeenCalledWith(resolve('C:/projects/app', 'package.json'), '{}', 'utf8');
    expect(mkdirSync).toHaveBeenCalledWith(resolve('C:/projects/app', 'src'));
    expect(mkdirSync).toHaveBeenCalledWith(resolve('C:/projects/app', 'public'));
    expect(generateComponent).toHaveBeenCalledWith('app-root', resolve('C:/projects/app', 'src'), false, 'scss');
  });
});
