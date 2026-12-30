import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installPackages } from '../../../utils/package-manager/package-manager.utils';
import { addCommand } from '../add.command';
import { PROJECT_PACKAGES } from './add-packages';

vi.mock('../../new/structure/structure', () => ({ readCliVersion: () => '1.2.3' }));
vi.mock('../../../utils/package-manager/package-manager.utils', () => ({ findPackageManager: () => ({ manager: 'npm' }), installPackages: vi.fn(async () => true) }));

/** Temporary project the command runs in. */
let dir: string;
let log: string[];

const packageJson = '{ "dependencies": { "@xaendar/core": "^1.2.3", "@xaendar/di": "workspace:*" }, "devDependencies": { "@xaendar/cli": "~1.2.0", "vite": "^8.4.2" } }\n';
const declared = () => JSON.parse(readFileSync(join(dir, 'package.json'), 'utf-8'));
const add = (...names: string[]) => addCommand().exitOverride().configureOutput({ writeErr: text => void log.push(text) }).parseAsync(names, { from: 'user' });

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'xaendar-add-packages-')));
  log = [];
  vi.spyOn(console, 'log').mockImplementation(message => void log.push(message));
  vi.spyOn(console, 'error').mockImplementation(message => void log.push(message));
  vi.spyOn(process, 'exit').mockImplementation(() => {
    throw new Error('process.exit');
  });
  vi.spyOn(process, 'cwd').mockReturnValue(join(dir, 'src'));
  writeFileSync(join(dir, 'xaendar.json'), '{ "name": "shop" }');
  writeFileSync(join(dir, 'package.json'), packageJson);
  mkdirSync(join(dir, 'node_modules/@xaendar/core'), { recursive: true });
  writeFileSync(join(dir, 'node_modules/@xaendar/core/package.json'), '{ "name": "@xaendar/core", "version": "1.2.3", "main": "core.js" }');
  writeFileSync(join(dir, 'node_modules/@xaendar/core/core.js'), '');
});

afterEach(() => {
  process.exitCode = undefined;
  vi.restoreAllMocks();
  vi.mocked(installPackages).mockClear().mockResolvedValue(true);
  rmSync(dir, { recursive: true, force: true });
});

describe('xd add <packages...>', () => {
  it('installs the packages with the ones their use imports, at the version of the CLI as the ones the project has', async () => {
    await add('router', '@xaendar/http');
    expect(declared()).toEqual({
      dependencies: { '@xaendar/core': '1.2.3', '@xaendar/di': 'workspace:*', '@xaendar/http': '1.2.3', '@xaendar/router': '1.2.3' },
      devDependencies: { '@xaendar/cli': '1.2.3', vite: '^8.4.2' }
    });
    expect(installPackages).toHaveBeenCalledExactlyOnceWith('npm', dir);
    expect(log).toEqual([
      '●  package.json now asks for exactly 1.2.3 of every package of Xaendar, so that they change together: xd update moves them.',
      '✔  Added with the version of the other packages of Xaendar: @xaendar/router, @xaendar/di, @xaendar/http'
    ]);
  });

  it('writes nothing in a project with another version than the CLI', async () => {
    writeFileSync(join(dir, 'node_modules/@xaendar/core/package.json'), '{ "name": "@xaendar/core", "version": "1.2.2", "main": "core.js" }');
    await expect(add('router')).rejects.toThrow('process.exit');
    expect(log[0]).toContain('This is xd 1.2.3, and the project has the version 1.2.2');
    expect(readFileSync(join(dir, 'package.json'), 'utf-8')).toBe(packageJson);
  });

  it('installs nothing the project has', async () => {
    await add('di');
    expect(readFileSync(join(dir, 'package.json'), 'utf-8')).toBe(packageJson);
    expect(installPackages).not.toHaveBeenCalled();
    expect(log).toEqual(['✔  Nothing to add: package.json has @xaendar/di.']);
  });

  it('tells a failed installation', async () => {
    vi.mocked(installPackages).mockResolvedValue(false);
    await add('forms');
    expect(log.slice(1)).toEqual(['✖  npm install failed: run it again to install @xaendar/forms.']);
    expect(process.exitCode).toBe(1);
  });

  it('writes nothing for a name it does not know, out of a project and without a name', async () => {
    await expect(add('forms', 'zod')).rejects.toThrow('process.exit');
    expect(log[0]).toMatch(/^✖ {2}xd add does not know "zod": .* and the packages common, di, .*, ssr\.$/);
    expect(readFileSync(join(dir, 'package.json'), 'utf-8')).toBe(packageJson);
    await expect(add()).rejects.toThrow();
    expect(log.at(-1)).toContain('Usage: add|a [options] [command] [packages...]');
    rmSync(join(dir, 'xaendar.json'));
    await expect(add('forms')).rejects.toThrow('process.exit');
    expect(log.at(-1)).toBe('✖  No xaendar.json found: run xd add inside a project.');
  });

  it('knows every package an application installs, each with the peers xd new gives no project', () => {
    const packages = resolve(import.meta.dirname, '../../../../..');
    const inEveryProject = ['core', 'reactivity', 'signals'];
    const ownCommand = ['pwa'];
    const expected = readdirSync(packages).sort().flatMap(folder => {
      const path = join(packages, folder, 'package.json');
      if (!existsSync(path)) {
        return [];
      }

      const { xaendar, peerDependencies = {}, peerDependenciesMeta = {} } = JSON.parse(readFileSync(path, 'utf-8'));
      // Without a command of its own on its page of npm, or with the one installing the packages its code is used with too
      const plain = xaendar?.install === undefined || `${xaendar.install}`.startsWith('npm install @xaendar/');
      if (xaendar?.target !== 'browser' || !plain || [...inEveryProject, ...ownCommand].includes(folder)) {
        return [];
      }

      const others = [...Object.keys(peerDependencies).filter(name => !peerDependenciesMeta[name]), ...(xaendar.install ?? '').split(' ')]
        .filter(name => name.startsWith('@xaendar/'))
        .map(name => name.slice('@xaendar/'.length))
        .filter(name => name !== folder && !inEveryProject.includes(name));
      expect(PROJECT_PACKAGES.get(folder)).toEqual(expect.arrayContaining(others));
      return [folder];
    });
    expect([...PROJECT_PACKAGES.keys()].sort()).toEqual(expected);
  });
});
