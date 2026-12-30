import { lstatSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:fs', () => ({
  lstatSync: vi.fn(),
  mkdirSync: vi.fn(),
  readdirSync: vi.fn(),
  statSync: vi.fn(),
  writeFileSync: vi.fn()
}));

vi.mock('../../utils/package-manager/package-manager.utils', () => ({
  installPackages: vi.fn(async () => true)
}));

vi.mock('../generate/component/component.command', () => ({
  generateComponent: vi.fn()
}));

vi.mock('./structure/structure', () => ({
  buildStructure: vi.fn()
}));

vi.mock('./prompt-style/prompt-style', () => ({
  promptStyle: vi.fn()
}));

import { installPackages } from '../../utils/package-manager/package-manager.utils';
import { generateComponent } from '../generate/component/component.command';
import { newCommand } from './new.command';
import { promptStyle } from './prompt-style/prompt-style';
import { CLIENT_RENDERING, ROUTED_CLIENT_RENDERING, ROUTED_SERVER_RENDERING, SERVER_RENDERING } from './rendering/rendering';
import { buildStructure } from './structure/structure';

const folder = { isDirectory: () => true } as ReturnType<typeof statSync>;

/**
 * Makes the given paths the only ones that exist, as folders.
 *
 * @param paths - The paths that exist.
 */
function existing(...paths: string[]): void {
  vi.mocked(lstatSync).mockImplementation(path => paths.includes(path as string) ? folder : undefined);
}

beforeEach(() => {
  vi.clearAllMocks();
  existing(process.cwd(), resolve('C:/projects'));
  vi.mocked(statSync).mockReturnValue(folder);
  vi.mocked(readdirSync).mockReturnValue([]);
  vi.mocked(buildStructure).mockReturnValue([]);
  process.stdin.isTTY = false;
});

const isTTY = process.stdin.isTTY;

afterAll(() => {
  process.stdin.isTTY = isTTY;
});

describe('newCommand()', () => {
  it('registers the "new" command requiring a project name argument', () => {
    const command = newCommand();

    expect(command.name()).toBe('new');
    expect(command.registeredArguments[0]?.required).toBe(true);
  });

  it('creates the project directory under the current working directory by default', async () => {
    const command = newCommand();

    await command.parseAsync(['my-app'], { from: 'user' });

    expect(mkdirSync).toHaveBeenCalledExactlyOnceWith(resolve(process.cwd(), 'my-app'));
  });

  it('creates the project directory under a custom path when --path is given', async () => {
    const command = newCommand();

    await command.parseAsync(['my-app', '--path', 'C:/projects'], { from: 'user' });

    expect(mkdirSync).toHaveBeenCalledExactlyOnceWith(resolve('C:/projects', 'my-app'));
  });

  it('exits with an error, without asking the style, when the target directory already exists and is not empty', async () => {
    process.stdin.isTTY = true;
    existing(resolve(process.cwd(), 'my-app'));
    vi.mocked(readdirSync).mockReturnValue(['file.txt'] as unknown as ReturnType<typeof readdirSync>);
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const command = newCommand();

    await expect(command.parseAsync(['my-app'], { from: 'user' })).rejects.toThrow('process.exit called');

    expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining('target directory is not empty'));
    expect(exitSpy).toHaveBeenCalledWith(1);
    expect(promptStyle).not.toHaveBeenCalled();
    expect(mkdirSync).not.toHaveBeenCalled();
  });

  it('exits with an error, without asking the style, when --path leads through a file', async () => {
    process.stdin.isTTY = true;
    const file = resolve('notes.txt');
    existing(file);
    vi.mocked(statSync).mockReturnValue({ isDirectory: () => false } as ReturnType<typeof statSync>);
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const command = newCommand();

    await expect(command.parseAsync(['my-app', '--path', 'notes.txt/apps'], { from: 'user' })).rejects.toThrow('process.exit called');

    expect(consoleErrorSpy).toHaveBeenCalledWith(`✖  Cannot create project: ${file} is not a directory`);
    expect(promptStyle).not.toHaveBeenCalled();
    expect(mkdirSync).not.toHaveBeenCalled();
  });

  it('creates the missing folders of --path with the project, one at a time', async () => {
    const command = newCommand();

    await command.parseAsync(['my-app', '--path', 'apps/new'], { from: 'user' });

    expect(vi.mocked(mkdirSync).mock.calls).toEqual([[resolve('apps')], [resolve('apps/new')], [resolve('apps/new/my-app')]]);
    expect(installPackages).toHaveBeenCalledWith('npm', resolve('apps/new/my-app'));
  });

  it('reuses an existing empty directory', async () => {
    existing(resolve(process.cwd(), 'my-app'));
    const command = newCommand();

    await command.parseAsync(['my-app'], { from: 'user' });

    expect(readdirSync).toHaveBeenCalledWith(resolve(process.cwd(), 'my-app'));
    expect(mkdirSync).not.toHaveBeenCalled();
    expect(installPackages).toHaveBeenCalled();
  });

  it('exits, writing nothing, when the folder is filled while the style is asked', async () => {
    process.stdin.isTTY = true;
    const directory = resolve(process.cwd(), 'my-app');
    vi.mocked(promptStyle).mockImplementation(async () => {
      // Another command, or the user, created the project meanwhile
      existing(directory);
      vi.mocked(readdirSync).mockReturnValue(['package.json'] as unknown as ReturnType<typeof readdirSync>);
      return 'css';
    });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const command = newCommand();

    await expect(command.parseAsync(['my-app'], { from: 'user' })).rejects.toThrow('process.exit called');

    expect(promptStyle).toHaveBeenCalledOnce();
    expect(consoleErrorSpy).toHaveBeenCalledWith(`✖  Cannot create project: target directory is not empty: ${directory}`);
    expect(mkdirSync).not.toHaveBeenCalled();
    expect(buildStructure).not.toHaveBeenCalled();
    expect(writeFileSync).not.toHaveBeenCalled();
    expect(installPackages).not.toHaveBeenCalled();
  });

  it('exits before writing anything when the name of the root component is not a valid custom element name', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const command = newCommand();

    await expect(command.parseAsync(['MyApp'], { from: 'user' })).rejects.toThrow('process.exit called');

    expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining('Tag <MyApp-root> is not a valid custom element name'));
    expect(exitSpy).toHaveBeenCalledWith(1);
    expect(mkdirSync).not.toHaveBeenCalled();
    expect(buildStructure).not.toHaveBeenCalled();
    expect(installPackages).not.toHaveBeenCalled();
  });

  it('exits with an error, without asking the style, when an invalid style is provided', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const command = newCommand();

    await expect(command.parseAsync(['my-app', '--style', 'styl'], { from: 'user' })).rejects.toThrow('process.exit called');

    expect(consoleErrorSpy).toHaveBeenCalledWith('✖  Invalid style option: styl. Use one of css, scss, sass, less.');
    expect(exitSpy).toHaveBeenCalledWith(1);
    expect(promptStyle).not.toHaveBeenCalled();
    expect(mkdirSync).not.toHaveBeenCalled();
  });

  it('asks the style on an interactive terminal when no style option is given', async () => {
    process.stdin.isTTY = true;
    vi.mocked(promptStyle).mockResolvedValue('sass');
    const command = newCommand();

    await command.parseAsync(['my-app'], { from: 'user' });

    expect(promptStyle).toHaveBeenCalled();
    expect(buildStructure).toHaveBeenCalledWith({ name: 'my-app', style: 'sass', rendering: CLIENT_RENDERING });
  });

  it('defaults to css, without asking, when no style option is given and the terminal is not interactive', async () => {
    const command = newCommand();

    await command.parseAsync(['my-app'], { from: 'user' });

    expect(promptStyle).not.toHaveBeenCalled();
    expect(buildStructure).toHaveBeenCalledWith({ name: 'my-app', style: 'css', rendering: CLIENT_RENDERING });
  });

  it('accepts a valid non-default style option, without asking', async () => {
    process.stdin.isTTY = true;
    const command = newCommand();

    await command.parseAsync(['my-app', '--style', 'scss'], { from: 'user' });

    expect(promptStyle).not.toHaveBeenCalled();
    expect(buildStructure).toHaveBeenCalledWith({ name: 'my-app', style: 'scss', rendering: CLIENT_RENDERING });
  });

  it('scaffolds a project rendering on the server with --ssr', async () => {
    const command = newCommand();

    await command.parseAsync(['my-app', '--ssr'], { from: 'user' });

    expect(buildStructure).toHaveBeenCalledWith({ name: 'my-app', style: 'css', rendering: SERVER_RENDERING });
  });

  it.each([
    [['--routing'], ROUTED_CLIENT_RENDERING],
    [['--ssr', '--routing'], ROUTED_SERVER_RENDERING]
  ])('scaffolds a project with a router with %j', async (flags, rendering) => {
    const command = newCommand();

    await command.parseAsync(['my-app', ...flags], { from: 'user' });

    expect(buildStructure).toHaveBeenCalledWith({ name: 'my-app', style: 'css', rendering });
  });

  it.each([
    [['--i18n'], CLIENT_RENDERING],
    [['--i18n', '--ssr'], SERVER_RENDERING],
    [['--i18n', '--ssr', '--routing'], ROUTED_SERVER_RENDERING]
  ])('translates the project with %j', async (flags, rendering) => {
    const command = newCommand();

    await command.parseAsync(['my-app', ...flags], { from: 'user' });

    expect(buildStructure).toHaveBeenCalledWith({ name: 'my-app', style: 'css', rendering, i18n: 'build' });
  });

  it.each(['build', 'runtime'])('translates the project in the mode --i18n names, %s', async mode => {
    await newCommand().parseAsync(['my-app', '--i18n', mode], { from: 'user' });

    expect(buildStructure).toHaveBeenCalledWith({ name: 'my-app', style: 'css', rendering: CLIENT_RENDERING, i18n: mode });
  });

  it('refuses any other mode, such as the name of the project written after the option', async () => {
    const command = newCommand().exitOverride().configureOutput({ writeErr: () => undefined });

    await expect(command.parseAsync(['--i18n', 'my-app'], { from: 'user' })).rejects.toThrow('write the name of the project before the option: xd new my-app --i18n.');
    expect(buildStructure).not.toHaveBeenCalled();
  });

  it('writes file entries returned by buildStructure to disk', async () => {
    vi.mocked(buildStructure).mockReturnValue([
      { type: 'file', name: 'package.json', content: '{}' }
    ]);
    const command = newCommand();

    await command.parseAsync(['my-app'], { from: 'user' });

    const projectDir = resolve(process.cwd(), 'my-app');
    expect(writeFileSync).toHaveBeenCalledWith(resolve(projectDir, 'package.json'), '{}', 'utf8');
  });

  it('treats entries without a type as files', async () => {
    vi.mocked(buildStructure).mockReturnValue([
      { name: 'README.md', content: 'hello' } as unknown as ReturnType<typeof buildStructure>[number]
    ]);
    const command = newCommand();

    await command.parseAsync(['my-app'], { from: 'user' });

    const projectDir = resolve(process.cwd(), 'my-app');
    expect(writeFileSync).toHaveBeenCalledWith(resolve(projectDir, 'README.md'), 'hello', 'utf8');
  });

  it('creates directory entries and recurses into their children', async () => {
    vi.mocked(buildStructure).mockReturnValue([
      {
        type: 'directory',
        name: 'src',
        children: [{ type: 'file', name: 'main.ts', content: 'console.log(1);' }]
      }
    ]);
    const command = newCommand();

    await command.parseAsync(['my-app'], { from: 'user' });

    const projectDir = resolve(process.cwd(), 'my-app');
    const srcDir = resolve(projectDir, 'src');
    expect(mkdirSync).toHaveBeenCalledWith(srcDir);
    expect(writeFileSync).toHaveBeenCalledWith(resolve(srcDir, 'main.ts'), 'console.log(1);', 'utf8');
  });

  it('creates directory entries with no children without recursing', async () => {
    vi.mocked(buildStructure).mockReturnValue([
      { type: 'directory', name: 'empty' }
    ]);
    const command = newCommand();

    await command.parseAsync(['my-app'], { from: 'user' });

    const projectDir = resolve(process.cwd(), 'my-app');
    expect(mkdirSync).toHaveBeenCalledWith(resolve(projectDir, 'empty'));
  });

  it('delegates generateComponent entries to the component generator with the resolved style', async () => {
    vi.mocked(buildStructure).mockReturnValue([
      { type: 'generateComponent', name: 'my-app-root' }
    ]);
    const command = newCommand();

    await command.parseAsync(['my-app', '--style', 'less'], { from: 'user' });

    const projectDir = resolve(process.cwd(), 'my-app');
    expect(generateComponent).toHaveBeenCalledWith('my-app-root', projectDir, false, 'less');
  });

  it('installs with npm inside the generated project directory', async () => {
    const command = newCommand();

    await command.parseAsync(['my-app'], { from: 'user' });

    const projectDir = resolve(process.cwd(), 'my-app');
    expect(installPackages).toHaveBeenCalledExactlyOnceWith('npm', projectDir);
  });
});
