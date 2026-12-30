import { describe, expect, it, vi } from 'vitest';
import { handleCommandFailure } from './command-failure.utils';

describe('handleCommandFailure()', () => {
  it('prints a failure of the file system as an error of the command, without its stack, and exits with code 1', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);

    handleCommandFailure(Object.assign(new Error('ENOENT: no such file or directory, open \'/projects/shop/tsconfig.json\''), { code: 'ENOENT', syscall: 'open' }));

    expect(error).toHaveBeenCalledExactlyOnceWith('✖  ENOENT: no such file or directory, open \'/projects/shop/tsconfig.json\'');
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
    error.mockRestore();
    exit.mockRestore();
  });

  it.each([
    ['a folder that may not be created', 'EACCES: permission denied, mkdir \'/projects/shop\'', { code: 'EACCES', syscall: 'mkdir' }],
    ['a folder that may not be listed', 'EACCES: permission denied, scandir \'/projects/shop\'', { code: 'EACCES', syscall: 'scandir' }],
    ['a folder read as a file, which names no path', 'EISDIR: illegal operation on a directory, read', { code: 'EISDIR', syscall: 'read' }],
    ['a file written on a full disk, which names no path', 'ENOSPC: no space left on device, write', { code: 'ENOSPC', syscall: 'write' }],
    ['a file written past the largest size the file system takes', 'EFBIG: file too large, write', { code: 'EFBIG', syscall: 'write' }],
    ['a file read from a failing disk', 'EIO: i/o error, read', { code: 'EIO', syscall: 'read' }],
    ['a working folder removed since the shell entered it', 'ENOENT: no such file or directory, uv_cwd', { code: 'ENOENT', syscall: 'uv_cwd' }],
    ['the folder of the project that cannot be entered', 'ENOENT: no such file or directory, chdir \'/projects/shop/src\' -> \'/projects/shop\'', { code: 'ENOENT', syscall: 'chdir', path: '/projects/shop/src', dest: '/projects/shop' }]
  ])('prints %s as a failure of the file system', (_description, message, fields) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);

    handleCommandFailure(Object.assign(new Error(message), fields));

    expect(error).toHaveBeenCalledExactlyOnceWith(`✖  ${message}`);
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
    error.mockRestore();
    exit.mockRestore();
  });

  it.each([
    ['a program that cannot be started', 'spawnSync git-not-installed ENOENT', { code: 'ENOENT', syscall: 'spawnSync git-not-installed', path: 'git-not-installed', spawnargs: ['rev-parse'] }],
    ['a program that cannot be started, awaited', 'spawn git ENOENT', { code: 'ENOENT', syscall: 'spawn git', path: 'git' }],
    ['a host that cannot be resolved', 'getaddrinfo ENOTFOUND dev.no-such-host.invalid', { code: 'ENOTFOUND', syscall: 'getaddrinfo', hostname: 'dev.no-such-host.invalid' }],
    ['a connection refused', 'connect ECONNREFUSED 127.0.0.1:1', { code: 'ECONNREFUSED', syscall: 'connect', address: '127.0.0.1' }],
    ['a port in use', 'listen EADDRINUSE: address already in use :::4200', { code: 'EADDRINUSE', syscall: 'listen', port: 4200 }],
    ['a connection reset', 'read ECONNRESET', { code: 'ECONNRESET', syscall: 'read' }],
    ['a connection closed while written', 'write EPIPE', { code: 'EPIPE', syscall: 'write' }],
    ['a program started from a working folder through a file', 'spawnSync git ENOTDIR', { code: 'ENOTDIR', syscall: 'spawnSync git', path: 'git', spawnargs: ['rev-parse'] }]
  ])('throws %s with its stack, although it names a system call: no failure of the file system', (_description, message, fields) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failure = Object.assign(new Error(message), fields);

    expect(() => handleCommandFailure(failure)).toThrow(failure);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('throws any other error, a defect, with its stack', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const defect = new TypeError('Cannot read properties of undefined');
    const coded = Object.assign(new Error('Command failed: npm i'), { code: 'ERR_CHILD_PROCESS' });

    expect(() => handleCommandFailure(defect)).toThrow(defect);
    expect(() => handleCommandFailure(coded)).toThrow(coded);
    expect(() => handleCommandFailure('text')).toThrow('text');
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
