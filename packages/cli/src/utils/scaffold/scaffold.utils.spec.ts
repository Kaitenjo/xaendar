import { lstatSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// No `accessSync`: whether the user may write in a folder is never asked, only the file system tells
vi.mock('node:fs', () => ({
  lstatSync: vi.fn(),
  mkdirSync: vi.fn(),
  readdirSync: vi.fn(),
  statSync: vi.fn(),
  writeFileSync: vi.fn()
}));

vi.mock('../../commands/generate/component/component.command', () => ({
  generateComponent: vi.fn()
}));

vi.mock('../package-manager/package-manager.utils', () => ({
  installPackages: vi.fn()
}));

vi.mock('../../commands/new/prompt-style/prompt-style', () => ({
  promptStyle: vi.fn()
}));

import { generateComponent } from '../../commands/generate/component/component.command';
import { promptStyle } from '../../commands/new/prompt-style/prompt-style';
import { installPackages } from '../package-manager/package-manager.utils';
import { checkProjectDirectory, createFiles, createProjectDirectory, installProject, resolveStyle } from './scaffold.utils';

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
  const file = { isDirectory: () => false } as ReturnType<typeof statSync>;

  /**
   * Makes the entries of the given paths exist, as folders: `lstatSync` and `statSync` read nothing at any other path.
   *
   * @param paths - The paths that exist.
   */
  function existing(...paths: string[]): void {
    const read = (path: unknown) => paths.includes(path as string) ? folder : undefined;
    vi.mocked(lstatSync).mockImplementation(read);
    vi.mocked(statSync).mockImplementation(read);
  }

  beforeEach(() => {
    vi.mocked(readdirSync).mockReset();
    vi.mocked(readdirSync).mockReturnValue([]);
  });

  it('accepts a missing folder whose closest existing parent is a folder, giving the folders to create, and an empty one', () => {
    existing(resolve('/projects'), resolve('/projects/empty'));

    expect(checkProjectDirectory(resolve('/projects/apps/shop'))).toEqual([resolve('/projects/apps'), resolve('/projects/apps/shop')]);
    expect(checkProjectDirectory(resolve('/projects/empty'))).toEqual([]);
    expect(lstatSync).toHaveBeenNthCalledWith(1, resolve('/projects/apps/shop'), { throwIfNoEntry: false });
    expect(statSync).toHaveBeenNthCalledWith(1, resolve('/projects'), { throwIfNoEntry: false });
    // Only the folder itself is read, to tell whether it is empty
    expect(readdirSync).toHaveBeenCalledExactlyOnceWith(resolve('/projects/empty'));
    expect(mkdirSync).not.toHaveBeenCalled();
  });

  it('exits on a folder that is not empty', () => {
    const error = stopOnExit();
    existing('/projects/app');
    vi.mocked(readdirSync).mockReturnValue(['file.txt'] as unknown as ReturnType<typeof readdirSync>);

    expect(() => checkProjectDirectory('/projects/app')).toThrow('process.exit');
    expect(error).toHaveBeenCalledWith('✖  Cannot create project: target directory is not empty: /projects/app');
  });

  it('exits when the folder, or the closest of its parents that exists, is a file', () => {
    const error = stopOnExit();
    vi.mocked(lstatSync).mockImplementation(path => path === resolve('/projects/app') || path === resolve('/projects/notes.txt') ? file : undefined);
    vi.mocked(statSync).mockReturnValue(file);

    expect(() => checkProjectDirectory(resolve('/projects/app'))).toThrow('process.exit');
    expect(() => checkProjectDirectory(resolve('/projects/notes.txt/app'))).toThrow('process.exit');
    expect(error).toHaveBeenNthCalledWith(1, `✖  Cannot create project: ${resolve('/projects/app')} is not a directory`);
    expect(error).toHaveBeenNthCalledWith(2, `✖  Cannot create project: ${resolve('/projects/notes.txt')} is not a directory`);
    expect(readdirSync).not.toHaveBeenCalled();
  });

  it('exits on a link leading nowhere, or to itself, which exists though no folder can be created through it', () => {
    const error = stopOnExit();
    const link = { isDirectory: () => false } as ReturnType<typeof lstatSync>;
    const loop = (): never => {
      throw Object.assign(new Error('ELOOP: too many symbolic links encountered'), { code: 'ELOOP' });
    };
    // Followed, a link leading nowhere names nothing
    vi.mocked(lstatSync).mockImplementation(path => path === resolve('/projects/dangling') ? link : undefined);
    vi.mocked(statSync).mockReturnValue(undefined);
    expect(() => checkProjectDirectory(resolve('/projects/dangling/apps/shop'))).toThrow('process.exit');

    // One leading to itself cannot be followed, nor a path through it read
    vi.mocked(lstatSync).mockImplementation(path => path === resolve('/projects/loop') ? link : loop());
    vi.mocked(statSync).mockImplementation(loop);
    expect(() => checkProjectDirectory(resolve('/projects/loop/shop'))).toThrow('process.exit');

    expect(error).toHaveBeenNthCalledWith(1, `✖  Cannot create project: ${resolve('/projects/dangling')} is not a directory`);
    expect(error).toHaveBeenNthCalledWith(2, `✖  Cannot create project: ${resolve('/projects/loop')} is not a directory`);
    expect(mkdirSync).not.toHaveBeenCalled();
  });

  it('exits when no part of the path exists, not even the root of its drive', () => {
    const error = stopOnExit();
    existing();
    const root = resolve('/');

    expect(() => checkProjectDirectory(resolve('/projects/app'))).toThrow('process.exit');
    expect(lstatSync).toHaveBeenLastCalledWith(root, { throwIfNoEntry: false });
    expect(statSync).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith(`✖  Cannot create project: ${root} does not exist`);
  });

  it('exits with the error of the file system when the folder exists and cannot be read', () => {
    const error = stopOnExit();
    const locked = resolve('/projects/locked');
    existing(resolve('/projects'), locked);
    vi.mocked(readdirSync).mockImplementation(() => {
      throw Object.assign(new Error(`EACCES: permission denied, scandir '${locked}'`), { code: 'EACCES', syscall: 'scandir' });
    });

    expect(() => checkProjectDirectory(locked)).toThrow('process.exit');
    expect(error).toHaveBeenCalledExactlyOnceWith(`✖  Cannot create project: EACCES: permission denied, scandir '${locked}'`);
  });
});

describe('createProjectDirectory()', () => {
  const folder = { isDirectory: () => true } as ReturnType<typeof statSync>;

  beforeEach(() => {
    vi.mocked(mkdirSync).mockReset();
    vi.mocked(lstatSync).mockImplementation(path => path === resolve('/projects') || path === resolve('/projects/empty') ? folder : undefined);
    vi.mocked(statSync).mockReturnValue(folder);
    vi.mocked(readdirSync).mockReturnValue([]);
  });

  it('creates the missing folders of the path one at a time, the closest to the root first, and none for an empty folder', () => {
    createProjectDirectory(resolve('/projects/apps/shop'));

    expect(vi.mocked(mkdirSync).mock.calls).toEqual([[resolve('/projects/apps')], [resolve('/projects/apps/shop')]]);

    createProjectDirectory(resolve('/projects/empty'));

    expect(mkdirSync).toHaveBeenCalledTimes(2);
  });

  it('checks the folder again, which may have been filled while the style was asked, and exits writing nothing', () => {
    const error = stopOnExit();
    vi.mocked(readdirSync).mockReturnValue(['package.json'] as unknown as ReturnType<typeof readdirSync>);

    expect(() => createProjectDirectory(resolve('/projects/empty'))).toThrow('process.exit');
    expect(error).toHaveBeenCalledWith(`✖  Cannot create project: target directory is not empty: ${resolve('/projects/empty')}`);
    expect(mkdirSync).not.toHaveBeenCalled();
  });

  it.each([
    ['ENOENT: no such file or directory, mkdir \'/proc/apps\''],
    ['EACCES: permission denied, mkdir \'/projects/apps\'']
  ])('exits with the error of the file system when a folder cannot be created: %s', message => {
    const error = stopOnExit();
    vi.mocked(mkdirSync).mockImplementationOnce(() => {
      throw new Error(message);
    });

    expect(() => createProjectDirectory(resolve('/projects/apps/shop'))).toThrow('process.exit');
    expect(error).toHaveBeenCalledExactlyOnceWith(`✖  Cannot create project: ${message}`);
    expect(mkdirSync).toHaveBeenCalledExactlyOnceWith(resolve('/projects/apps'));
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

describe('installProject()', () => {
  afterEach(() => {
    process.exitCode = undefined;
  });

  it('installs the packages of the project with npm', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(installPackages).mockResolvedValue(true);

    await installProject('/projects/shop');

    expect(installPackages).toHaveBeenCalledExactlyOnceWith('npm', '/projects/shop');
    expect(error).not.toHaveBeenCalled();
    expect(process.exitCode).toBeUndefined();
  });

  it.each([
    ['1 when npm fails', undefined, 1],
    ['the one of the signal that interrupted it', 130, 130]
  ])('tells where the project is and what to run there, with the exit code %s', async (_, given, code) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(installPackages).mockImplementation(async () => {
      process.exitCode = given;
      return false;
    });

    await installProject('/projects/shop');

    expect(error).toHaveBeenCalledExactlyOnceWith('✖  npm install failed. The project is written in /projects/shop: run npm install there.');
    expect(process.exitCode).toBe(code);
  });
});
