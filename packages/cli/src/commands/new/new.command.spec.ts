import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:fs', () => ({
  existsSync: vi.fn(),
  mkdirSync: vi.fn(),
  readdirSync: vi.fn(),
  statSync: vi.fn(),
  writeFileSync: vi.fn()
}));

vi.mock('node:child_process', () => ({
  execSync: vi.fn()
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

import { generateComponent } from '../generate/component/component.command';
import { newCommand } from './new.command';
import { promptStyle } from './prompt-style/prompt-style';
import { CLIENT_RENDERING, SERVER_RENDERING } from './rendering/rendering';
import { buildStructure } from './structure/structure';

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(existsSync).mockReturnValue(false);
  vi.mocked(statSync).mockReturnValue({ isDirectory: () => true } as ReturnType<typeof statSync>);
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

    expect(mkdirSync).toHaveBeenCalledWith(resolve(process.cwd(), 'my-app'), { recursive: true });
  });

  it('creates the project directory under a custom path when --path is given', async () => {
    const command = newCommand();

    await command.parseAsync(['my-app', '--path', 'C:/projects'], { from: 'user' });

    expect(mkdirSync).toHaveBeenCalledWith(resolve('C:/projects', 'my-app'), { recursive: true });
  });

  it('exits with an error, without asking the style, when the target directory already exists and is not empty', async () => {
    process.stdin.isTTY = true;
    vi.mocked(existsSync).mockReturnValue(true);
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
    vi.mocked(existsSync).mockImplementation(path => path === file);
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

  it('creates the missing folders of --path with the project', async () => {
    vi.mocked(existsSync).mockImplementation(path => path === process.cwd());
    const command = newCommand();

    await command.parseAsync(['my-app', '--path', 'apps/new'], { from: 'user' });

    expect(mkdirSync).toHaveBeenCalledExactlyOnceWith(resolve('apps/new/my-app'), { recursive: true });
    expect(execSync).toHaveBeenCalledWith('npm i', { stdio: 'inherit', cwd: resolve('apps/new/my-app') });
  });

  it('reuses an existing empty directory', async () => {
    vi.mocked(existsSync).mockReturnValue(true);
    vi.mocked(readdirSync).mockReturnValue([] as unknown as ReturnType<typeof readdirSync>);
    const command = newCommand();

    await command.parseAsync(['my-app'], { from: 'user' });

    expect(readdirSync).toHaveBeenCalledWith(resolve(process.cwd(), 'my-app'));
    expect(execSync).toHaveBeenCalled();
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
    expect(execSync).not.toHaveBeenCalled();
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

  it('runs "npm i" inside the generated project directory', async () => {
    const command = newCommand();

    await command.parseAsync(['my-app'], { from: 'user' });

    const projectDir = resolve(process.cwd(), 'my-app');
    expect(execSync).toHaveBeenCalledWith('npm i', { stdio: 'inherit', cwd: projectDir });
  });
});
