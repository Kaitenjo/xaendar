import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, parse } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findPackageManager, findPublishedVersion, installPackages } from './package-manager.utils';

vi.mock('node:child_process', () => ({ spawnSync: vi.fn() }));

/**
 * Has the next program end as given.
 */
const ends = (result: { status: number | null, stdout?: string, stderr?: string }) => vi.mocked(spawnSync).mockReturnValueOnce(result as never);

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'xaendar-package-manager-'));
  mkdirSync(join(root, '.git'));
  mkdirSync(join(root, 'apps/shop'), { recursive: true });
});

afterEach(() => {
  vi.resetAllMocks();
  rmSync(root, { recursive: true, force: true });
});

describe('findPackageManager()', () => {
  it.each([
    ['package-lock.json', 'npm'],
    ['pnpm-lock.yaml', 'pnpm'],
    ['yarn.lock', 'yarn'],
    ['bun.lock', 'bun']
  ])('reads %s as the lockfile of %s, in the folder or above it', (file, manager) => {
    writeFileSync(join(root, file), '');
    expect(findPackageManager(root)).toEqual({ manager, lockfile: join(root, file) });
    expect(findPackageManager(join(root, 'apps/shop'))).toEqual({ manager, lockfile: join(root, file) });
  });

  it('takes the nearest lockfile, and npm without any in the repository or up to the root of the file system', () => {
    expect(findPackageManager(join(root, 'apps/shop'))).toEqual({ manager: 'npm' });
    expect(findPackageManager(parse(root).root)).toEqual({ manager: 'npm' });

    writeFileSync(join(root, 'yarn.lock'), '');
    writeFileSync(join(root, 'apps/package-lock.json'), '');
    expect(findPackageManager(join(root, 'apps/shop')).manager).toBe('npm');
    // The one xd new left, beside the one of the package manager used since
    writeFileSync(join(root, 'apps/pnpm-lock.yaml'), '');
    expect(findPackageManager(join(root, 'apps/shop')).manager).toBe('pnpm');
  });
});

describe('installPackages()', () => {
  it('installs in the folder, telling whether it succeeded', () => {
    ends({ status: 0 });
    expect(installPackages('pnpm', root)).toBe(true);
    expect(spawnSync).toHaveBeenCalledExactlyOnceWith('pnpm install', { cwd: root, shell: true, stdio: 'inherit' });

    ends({ status: null });
    expect(installPackages('npm', root)).toBe(false);
  });
});

describe('findPublishedVersion()', () => {
  it('gives the version a tag stands for', () => {
    ends({ status: 0, stdout: '1.6.0\n', stderr: '' });
    expect(findPublishedVersion('latest', root)).toEqual({ version: '1.6.0' });
    expect(spawnSync).toHaveBeenCalledExactlyOnceWith('npm view @xaendar/cli@latest version', { cwd: root, shell: true, encoding: 'utf-8' });
  });

  it('tells why it is not found', () => {
    ends({ status: 1, stdout: '', stderr: 'npm error code E404\n' });
    expect(findPublishedVersion('9.9.9', root)).toEqual({ error: 'npm error code E404' });
    ends({ status: 0, stdout: '', stderr: '' });
    expect(findPublishedVersion('9.9.9', root)).toEqual({ error: 'No version 9.9.9 of the packages is published' });
  });
});
