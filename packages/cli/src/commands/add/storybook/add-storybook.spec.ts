import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installPackages } from '../../../utils/package-manager/package-manager.utils';
import { gitignore } from '../../new/templates/gitignore/gitignore';
import { addCommand } from '../add.command';

vi.mock('../../new/structure/structure', () => ({ readCliVersion: () => '1.2.3' }));
vi.mock('../../../utils/package-manager/package-manager.utils', () => ({ findPackageManager: () => ({ manager: 'npm' }), installPackages: vi.fn(async () => true) }));

/** Temporary project the command runs in. */
let dir: string;
let cwd: string;
let log: string[];

function write(files: Record<string, string>): void {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, dirname(path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
}

const read = (path: string) => readFileSync(join(dir, path), 'utf-8');
const add = () => addCommand().parseAsync(['storybook'], { from: 'user' });

beforeEach(() => {
  cwd = process.cwd();
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'xaendar-add-storybook-')));
  log = [];
  vi.spyOn(console, 'log').mockImplementation(message => void log.push(message));
  vi.spyOn(console, 'error').mockImplementation(message => void log.push(message));
  vi.spyOn(process, 'exit').mockImplementation(() => {
    throw new Error('process.exit');
  });
  write({
    'xaendar.json': '{ "name": "shop", "generate": { "components": { "style": "scss" } } }\n',
    'package.json': '{ "name": "shop", "scripts": { "start": "xd start" }, "devDependencies": { "vite": "^8.4.2" } }\n',
    'vite.config.mjs': "export default { root: 'src' };",
    'src/styles.scss': '',
    'tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } }, "include": ["src/**/*.ts"] }',
    '.gitignore': gitignore()
  });
  process.chdir(join(dir, 'src'));
});

afterEach(() => {
  process.chdir(cwd);
  process.exitCode = undefined;
  vi.restoreAllMocks();
  vi.mocked(installPackages).mockClear().mockResolvedValue(true);
  rmSync(dir, { recursive: true, force: true });
});

describe('xd add storybook', () => {
  it('writes the configuration, the scripts and the packages, installed', async () => {
    await add();
    expect(read('.storybook/main.ts')).toContain("framework: '@xaendar/storybook',\n  stories: ['../src/**/*.stories.ts'],\n  addons: ['@storybook/addon-docs']");
    expect(read('.storybook/preview.ts')).toContain("/// <reference types=\"vite/client\" />\nimport type { Preview } from '@xaendar/storybook';\nimport '../src/styles.scss';\n\nconst preview: Preview = {");
    expect(JSON.parse(read('.storybook/tsconfig.json'))).toEqual({ extends: '../tsconfig.json', include: ['**/*.ts'] });
    expect(read('.gitignore')).toBe(`${gitignore()}\n# Storybook\nstorybook-static/\n`);
    const packageJson = JSON.parse(read('package.json'));
    expect(packageJson.scripts).toEqual({ 'build-storybook': 'storybook build', start: 'xd start', storybook: 'storybook dev -p 6006' });
    expect(Object.entries(packageJson.devDependencies)).toEqual([
      ['@storybook/addon-docs', '^11.1.0'], ['@xaendar/storybook', '1.2.3'], ['storybook', '^11.1.0'], ['vite', '^8.4.2']
    ]);
    expect(installPackages).toHaveBeenCalledWith('npm', dir);
    expect(log[0]).toBe(`✔  Storybook added:\n   ${join('.storybook/main.ts')}\n   ${join('.storybook/preview.ts')}\n   .storybook/tsconfig.json\n   .gitignore\n   package.json`);
  });

  it('shows the stories of the libraries of a workspace, and leaves what the project has', async () => {
    const packageJson = `${JSON.stringify({
      scripts: { storybook: 'mine', 'build-storybook': 'mine' },
      devDependencies: { '@storybook/addon-docs': '^11.2.0', '@xaendar/storybook': '^1.2.3', storybook: '^11.2.0' }
    }, null, 2)}\n`;
    write({
      'xaendar.json': '{ "libs": { "@acme/ui": { "root": "libraries/ui", "entry": "src/public-api.ts" } } }',
      'package.json': packageJson,
      'vite.config.mjs': 'export default {};',
      '.gitignore': 'storybook-static\n'
    });
    rmSync(join(dir, 'src/styles.scss'));
    await add();
    expect(read('.storybook/main.ts')).toContain("stories: ['../src/**/*.stories.ts', '../libraries/ui/src/**/*.stories.ts'],");
    expect(read('.storybook/preview.ts')).not.toMatch(/styles\.|<reference/);
    expect([read('package.json'), read('.gitignore')]).toEqual([packageJson, 'storybook-static\n']);
    expect(installPackages).not.toHaveBeenCalled();
  });

  it('tells a failed installation, in a project without a .gitignore', async () => {
    rmSync(join(dir, '.gitignore'));
    rmSync(join(dir, 'tsconfig.json'));
    vi.mocked(installPackages).mockResolvedValue(false);
    await add();
    expect(log).toContain('✖  npm install failed: run it again to install @storybook/addon-docs, @xaendar/storybook, storybook.');
    expect(log).toContain('●  Files written:\n   .storybook/main.ts\n   .storybook/preview.ts\n   package.json');
    expect(log.join()).not.toContain('Storybook added');
    expect(process.exitCode).toBe(1);
    expect(existsSync(join(dir, '.gitignore'))).toBe(false);
  });

  it('writes nothing out of a project, nor in one having it already', async () => {
    mkdirSync(join(dir, '.storybook'));
    await expect(add()).rejects.toThrow('process.exit');
    expect(log[0]).toBe(`✖  The project has Storybook already: ${join(dir, '.storybook')} exists.`);
    rmSync(join(dir, 'xaendar.json'));
    await expect(add()).rejects.toThrow('process.exit');
    expect(log[1]).toBe('✖  No xaendar.json found: run xd add storybook inside a project.');
    expect(existsSync(join(dir, '.storybook/main.ts'))).toBe(false);
  });
});
