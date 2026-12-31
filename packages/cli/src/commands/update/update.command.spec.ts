import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findPackageManager, findPublishedVersion, installPackages } from '../../utils/package-manager/package-manager.utils';
import { updateCommand } from './update.command';

vi.mock('../../utils/package-manager/package-manager.utils', () => ({
  findPackageManager: vi.fn(),
  findPublishedVersion: vi.fn(),
  installPackages: vi.fn()
}));

let root: string;
let printed: string[];

/**
 * Writes a file of the project.
 */
const write = (path: string, content: unknown) => {
  mkdirSync(join(root, path, '..'), { recursive: true });
  writeFileSync(join(root, path), JSON.stringify(content));
};

/**
 * Gives the versions of the packages a file depends on.
 */
const versionsOf = (path: string) => JSON.parse(readFileSync(join(root, path), 'utf-8')).dependencies;

/**
 * Runs the command from a folder of the project.
 */
const run = (args: string[] = [], folder = '') => {
  vi.spyOn(process, 'cwd').mockReturnValue(join(root, folder));
  return updateCommand().exitOverride().configureOutput({ writeErr: () => undefined }).parseAsync(args, { from: 'user' });
};

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'xaendar-update-')));
  printed = [];
  for (const method of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, method).mockImplementation(line => printed.push(line));
  }

  vi.mocked(findPublishedVersion).mockReturnValue({ version: '1.6.0', peers: [] });
  vi.mocked(installPackages).mockResolvedValue(true);
  vi.mocked(findPackageManager).mockReturnValue({ manager: 'npm' });
});

afterEach(() => {
  process.exitCode = undefined;
  vi.restoreAllMocks();
  vi.mocked(installPackages).mockReset();
  rmSync(root, { recursive: true, force: true });
});

describe('xd update', () => {
  it('updates the project and the libraries of a workspace from any of its folders, then installs once', async () => {
    write('xaendar.json', { libs: { '@acme/ui': { root: 'libraries/ui' }, '@acme/new': { root: 'libraries/new' } } });
    write('package.json', { dependencies: { '@xaendar/core': '^1.5.2' } });
    write('libraries/ui/package.json', { dependencies: { '@xaendar/core': '^1.5.0', '@xaendar/di': 'workspace:*' } });
    await run([], 'libraries/ui');

    expect(findPublishedVersion).toHaveBeenLastCalledWith('latest', root);
    expect(versionsOf('package.json')).toEqual({ '@xaendar/core': '^1.6.0' });
    expect(versionsOf('libraries/ui/package.json')).toEqual({ '@xaendar/core': '^1.6.0', '@xaendar/di': 'workspace:*' });
    expect(installPackages).toHaveBeenCalledExactlyOnceWith('npm', root);
    expect(printed).toEqual([
      '●  package.json',
      '   @xaendar/core  ^1.5.2 → ^1.6.0',
      `●  ${join('libraries', 'ui', 'package.json')}`,
      '   @xaendar/core  ^1.5.0 → ^1.6.0',
      '⚠  @xaendar/di  workspace:*, left as it is: update it by hand',
      '✔  Xaendar updated to 1.6.0. What changed: https://xaendar.eu/en/reference/changelog'
    ]);
  });

  it('adds what the new version of core is installed with, to the libraries too', async () => {
    vi.mocked(findPublishedVersion).mockReturnValue({ version: '1.6.0', peers: ['@xaendar/reactivity'] });
    write('xaendar.json', { libs: { '@acme/ui': { root: 'libraries/ui' } } });
    write('package.json', { dependencies: { '@xaendar/core': '1.5.2' } });
    write('libraries/ui/package.json', { peerDependencies: { '@xaendar/core': '^1.5.2' } });
    await run();

    expect(versionsOf('package.json')).toEqual({ '@xaendar/core': '1.6.0', '@xaendar/reactivity': '1.6.0' });
    expect(JSON.parse(readFileSync(join(root, 'libraries/ui/package.json'), 'utf-8'))).toEqual({ peerDependencies: { '@xaendar/core': '^1.6.0', '@xaendar/reactivity': '^1.6.0' } });
    expect(printed).toEqual(expect.arrayContaining(['   @xaendar/core  1.5.2 → 1.6.0', '   @xaendar/reactivity  1.6.0, added', '   @xaendar/reactivity  ^1.6.0, added']));
  });

  it('updates a project without xaendar.json to the version given, leaving the lockfile of another package manager alone', async () => {
    write('package.json', { dependencies: { '@xaendar/core': '1.5.2' } });
    const lockfile = join(root, 'pnpm-lock.yaml');
    writeFileSync(lockfile, 'lockfileVersion: 9');
    vi.mocked(findPackageManager).mockReturnValue({ manager: 'pnpm', lockfile });
    await run(['1.6.0']);
    expect(readFileSync(lockfile, 'utf-8')).toBe('lockfileVersion: 9');
    expect(findPublishedVersion).toHaveBeenLastCalledWith('1.6.0', root);
    expect(versionsOf('package.json')).toEqual({ '@xaendar/core': '1.6.0' });
  });

  it('writes and installs nothing with --dry-run, nor with nothing to update', async () => {
    write('package.json', { dependencies: { '@xaendar/core': '1.5.2' } });
    await run(['--dry-run']);
    expect(versionsOf('package.json')).toEqual({ '@xaendar/core': '1.5.2' });
    expect(printed).toEqual(['●  package.json', '   @xaendar/core  1.5.2 → 1.6.0']);

    write('package.json', { dependencies: { '@xaendar/core': '1.6.0' } });
    await run();
    expect(printed.at(-1)).toBe('✔  Nothing to update to 1.6.0');
    expect(installPackages).not.toHaveBeenCalled();
    expect(process.exitCode).toBeUndefined();
  });

  it('puts the files back when the installation fails', async () => {
    write('package.json', { dependencies: { '@xaendar/core': '1.5.2' } });
    const lockfile = { packages: { 'node_modules/@xaendar/core': { version: '1.5.2' }, 'node_modules/vite': {} } };
    write('package-lock.json', lockfile);
    vi.mocked(findPackageManager).mockReturnValue({ manager: 'npm', lockfile: join(root, 'package-lock.json') });
    const readLockfile = () => JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf-8'));
    vi.mocked(installPackages).mockImplementation(async () => {
      expect(versionsOf('package.json')).toEqual({ '@xaendar/core': '1.6.0' });
      // npm chooses the versions of the packages again
      expect(readLockfile()).toEqual({ packages: { 'node_modules/vite': {} } });
      return false;
    });
    await run();
    expect(versionsOf('package.json')).toEqual({ '@xaendar/core': '1.5.2' });
    expect(readLockfile()).toEqual(lockfile);
    expect(printed.at(-1)).toBe('✖  npm install failed: the files of the project are back as they were. If it stopped halfway, run npm install to complete node_modules again.');
    expect(process.exitCode).toBe(1);

    // Interrupted, with the exit code of its signal
    vi.mocked(installPackages).mockImplementation(async () => {
      process.exitCode = 130;
      return false;
    });
    await run();
    expect(versionsOf('package.json')).toEqual({ '@xaendar/core': '1.5.2' });
    expect(process.exitCode).toBe(130);
  });

  it('puts back the lockfile of any package manager, written before the step that failed', async () => {
    const lockfile = join(root, 'bun.lockb');
    const original = Buffer.from([0x23, 0xff, 0xfe, 0x00]);
    writeFileSync(lockfile, original);
    vi.mocked(findPackageManager).mockReturnValue({ manager: 'bun', lockfile });
    vi.mocked(installPackages).mockImplementation(async () => {
      expect(readFileSync(lockfile)).toEqual(original);
      writeFileSync(lockfile, 'new');
      return false;
    });
    await run();
    expect(readFileSync(lockfile)).toEqual(original);
  });

  it('fails outside a project, for a version never published and for one that is none', async () => {
    await run();
    expect(printed).toEqual([`✖  No package.json in ${root}: run the command inside a project.`]);
    expect(process.exitCode).toBe(1);

    process.exitCode = undefined;
    write('package.json', {});
    vi.mocked(findPublishedVersion).mockReturnValue({ error: 'E404' });
    await run(['9.9.9']);
    expect(printed.at(-1)).toBe('✖  Cannot find the version 9.9.9 of Xaendar: E404');
    expect(process.exitCode).toBe(1);

    await expect(run(['1.6.0; rm'])).rejects.toThrow('Give a version, as 1.6.0 or 1.6, or a tag, as latest.');
    await expect(run(['^1.6.0'])).rejects.toThrow('Give a version');
  });
});
