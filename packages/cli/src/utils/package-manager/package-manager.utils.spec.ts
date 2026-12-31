import { spawn, spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, parse } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { findPackageManager, findPublishedVersion, installPackages } from './package-manager.utils';

vi.mock('node:child_process', () => ({ spawn: vi.fn(), spawnSync: vi.fn() }));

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
  /**
   * The package manager running.
   */
  let child: EventEmitter & { kill: Mock };

  beforeEach(() => {
    child = Object.assign(new EventEmitter(), { kill: vi.fn() });
    vi.mocked(spawn).mockReturnValue(child as never);
  });

  afterEach(() => {
    process.exitCode = undefined;
  });

  it.each([
    ['npm', 'npm install'],
    ['pnpm', 'pnpm install --no-frozen-lockfile --config.strict-dep-builds=false'],
    ['yarn', 'yarn install --no-immutable'],
    ['bun', 'bun install']
  ] as const)('installs with %s in the folder, writing the lockfile in a CI too, a script waiting for a decision being no failure', async (manager, command) => {
    const installed = installPackages(manager, root);
    child.emit('close', 0);
    expect(await installed).toBe(true);
    expect(spawn).toHaveBeenCalledExactlyOnceWith(`exec ${command}`, { cwd: root, env: { ...process.env, NoDefaultCurrentDirectoryInExePath: '1' }, shell: true, stdio: 'inherit' });
  });

  it('tells an installation that failed or did not start', async () => {
    const failed = installPackages('npm', root);
    child.emit('close', 1);
    expect(await failed).toBe(false);

    const notStarted = installPackages('npm', root);
    child.emit('error', new Error('spawn EAGAIN'));
    expect(await notStarted).toBe(false);
    expect(process.exitCode).toBeUndefined();
  });

  it.each([['SIGINT', 130, 0], ['SIGHUP', 129, 0], ['SIGTERM', 143, 1]] as const)('waits for the package manager to end after %s', async (signal, code, sent) => {
    const listeners = process.listenerCount(signal);
    vi.mocked(spawn).mockImplementation(() => {
      // Listened to already: the package manager may be interrupted as soon as it starts
      expect(process.listenerCount(signal)).toBe(listeners + 1);
      return child as never;
    });
    const installed = installPackages('npm', root);
    process.emit(signal, signal);
    // The terminal sent the signal to the package manager as well, but for the one another program sends
    expect(child.kill).toHaveBeenCalledTimes(sent);
    child.emit('close', null);
    expect(await installed).toBe(false);
    expect(process.exitCode).toBe(code);
    expect(process.listenerCount(signal)).toBe(listeners);
  });

  it('gives the exit code of the signal which ended the package manager, told before its own', async () => {
    const installed = installPackages('npm', root);
    child.emit('close', null, 'SIGINT');
    expect(await installed).toBe(false);
    expect(process.exitCode).toBe(130);
  });

  it('installs through the shell of Windows, which has no exec', async () => {
    const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
    Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
    const installed = installPackages('npm', root);
    Object.defineProperty(process, 'platform', platform);
    child.emit('close', 0);
    expect(await installed).toBe(true);
    expect(spawn).toHaveBeenCalledExactlyOnceWith('npm install', { cwd: root, env: { ...process.env, NoDefaultCurrentDirectoryInExePath: '1' }, shell: true, stdio: 'inherit' });
  });

  it('leaves the exit code of an installation that succeeded all the same', async () => {
    const installed = installPackages('npm', root);
    process.emit('SIGINT', 'SIGINT');
    child.emit('close', 0);
    expect(await installed).toBe(true);
    expect(process.exitCode).toBeUndefined();
  });
});

describe('findPublishedVersion()', () => {
  it('gives the version a tag stands for, and the packages of Xaendar core is installed with', () => {
    ends({ status: 0, stdout: '{ "version": "1.6.0", "peerDependencies": { "@xaendar/reactivity": "1.6.0", "typescript": "^6.0.0" } }\n', stderr: '' });
    expect(findPublishedVersion('latest', root)).toEqual({ version: '1.6.0', peers: ['@xaendar/reactivity'] });
    expect(spawnSync).toHaveBeenCalledExactlyOnceWith('npm view @xaendar/core@latest version peerDependencies --json', { cwd: root, env: { ...process.env, NoDefaultCurrentDirectoryInExePath: '1' }, shell: true, encoding: 'utf-8' });
  });

  it('gives the highest version a part of one stands for, written alone by npm when it has no peers', () => {
    ends({ status: 0, stdout: '["1.6.0", { "version": "1.9.1", "peerDependencies": { "@xaendar/reactivity": "1.9.1" } }]', stderr: '' });
    expect(findPublishedVersion('1', root)).toEqual({ version: '1.9.1', peers: ['@xaendar/reactivity'] });
    ends({ status: 0, stdout: '["1.6.0", "1.10.0", "1.10.2"]', stderr: '' });
    expect(findPublishedVersion('1', root)).toEqual({ version: '1.10.2', peers: [] });
    ends({ status: 0, stdout: '"1.6.0"', stderr: '' });
    expect(findPublishedVersion('1.6', root)).toEqual({ version: '1.6.0', peers: [] });
    ends({ status: 0, stdout: '[{ "version": "1.6.0" }]', stderr: '' });
    expect(findPublishedVersion('1.6', root)).toEqual({ version: '1.6.0', peers: [] });
  });

  it('tells why it is not found', () => {
    ends({ status: 1, stdout: '', stderr: 'npm error code E404\n' });
    expect(findPublishedVersion('9.9.9', root)).toEqual({ error: 'npm error code E404' });
    for (const stdout of ['', '[]']) {
      ends({ status: 0, stdout, stderr: '' });
      expect(findPublishedVersion('9.9.9', root)).toEqual({ error: 'No version 9.9.9 of the packages is published' });
    }
  });
});
