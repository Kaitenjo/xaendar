import { XaendarPluginError } from '@xaendar/build-tools';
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

  it('prints the message alone of an error of the project the user can fix', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);

    handleCommandFailure(new XaendarPluginError('The secondary entry "testing" of @acme/ui is not a path of the exports of its package'));

    expect(error).toHaveBeenCalledExactlyOnceWith('✖  The secondary entry "testing" of @acme/ui is not a path of the exports of its package');
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
    error.mockRestore();
    exit.mockRestore();
  });

  it('takes the colors off the message and writes as escapes the control characters left, which the terminal would run', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);

    handleCommandFailure(Object.assign(new Error('\u001b[31mevil-ui 1.0.0\u001b[39m\r\b was compiled\n\tby Xaendar'), { plugin: 'xaendar', hook: 'config' }));

    expect(error).toHaveBeenCalledExactlyOnceWith('✖  [plugin xaendar] evil-ui 1.0.0\\u000d\\u0008 was compiled\n\tby Xaendar');
    error.mockRestore();
    exit.mockRestore();
  });

  it.each(['config', 'configResolved'])('prints what a plugin refuses in its hook %s without the stack, never one of its defects', hook => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    const refusal = { plugin: 'xaendar-design-tokens', hook };

    handleCommandFailure(Object.assign(new Error('Cannot find src/tokens.css, which the design tokens list'), refusal));

    expect(error).toHaveBeenCalledExactlyOnceWith('✖  [plugin xaendar-design-tokens] Cannot find src/tokens.css, which the design tokens list');
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
    expect(() => handleCommandFailure(Object.assign(new TypeError('list is not iterable'), refusal))).toThrow('list is not iterable');
    error.mockRestore();
    exit.mockRestore();
  });

  it.each([
    ['a program that cannot be started', 'spawnSync git-not-installed ENOENT', { code: 'ENOENT', syscall: 'spawnSync git-not-installed', path: 'git-not-installed', spawnargs: ['rev-parse'] }],
    ['a program that cannot be started, awaited', 'spawn git ENOENT', { code: 'ENOENT', syscall: 'spawn git', path: 'git' }],
    ['a connection refused', 'connect ECONNREFUSED 127.0.0.1:1', { code: 'ECONNREFUSED', syscall: 'connect', address: '127.0.0.1' }],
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

  it.each([
    [
      'the errors of a build, without the frames of the bundler',
      Object.assign(new Error('\u001b[31mBuild failed with 2 errors:\n\n[plugin xaendar]\nRolldownError: Type check failed - 1 error(s)\n    at error (file:///app/node_modules/rolldown/dist/logs.mjs:195:24)\n    at async build (file:///app/node_modules/vite/dist/node.js:1:1)\n\nError: [vite]: Rolldown failed to resolve import "nope"\n    at viteLog (file:///app/node_modules/vite/dist/node.js:2:2)\u001b[39m'), { errors: [new Error('Type check failed - 1 error(s)'), new Error('nope')] }),
      'Build failed with 2 errors:\n\n[plugin xaendar]\nType check failed - 1 error(s)\n\n[vite]: Rolldown failed to resolve import "nope"'
    ],
    [
      'a build stopped by a defect of a plugin, with the frames telling where it is',
      Object.assign(new Error('Build failed with 1 error:\n\n[plugin mine] /app/src/main.ts\nTypeError: Cannot read properties of null (reading \'x\')\n    at transform (file:///app/plugin.mjs:7:37)'), { errors: [new TypeError('Cannot read properties of null (reading \'x\')')] }),
      'Build failed with 1 error:\n\n[plugin mine] /app/src/main.ts\nTypeError: Cannot read properties of null (reading \'x\')\n    at transform (file:///app/plugin.mjs:7:37)'
    ],
    [
      'an error in the code of the Vite configuration, naming it',
      Object.assign(new ReferenceError('prot is not defined'), { stack: 'ReferenceError: prot is not defined\n    at file:///app/node_modules/.vite-temp/vite.config.ts.timestamp-1798669059731-08cdf99b30b748.mjs:12:16\n    at #evaluateSync (node:internal/modules/esm/module_job:702:24)' }),
      'vite.config.ts: ReferenceError: prot is not defined'
    ],
    [
      'a module the Vite configuration imports that is missing, by the path of the configuration',
      Object.assign(new Error('Cannot find package \'nope\' imported from /app/node_modules/.vite-temp/vite.config.ts.timestamp-1798669063823-c7beddc572c908.mjs'), { code: 'ERR_MODULE_NOT_FOUND' }),
      'Cannot find package \'nope\' imported from /app/vite.config.ts'
    ],
    [
      'the message of a plugin whole, a line of it beginning as a frame',
      Object.assign(new Error('Build failed with 1 error:\n\n[plugin mine]\nError: The keys are wrong\n    at least one is needed\n    at new Promise (<anonymous>)\n    at async Promise.all (index 0)\n    at file:///app/plugin.mjs:7:37'), { errors: [new Error('The keys are wrong')] }),
      'Build failed with 1 error:\n\n[plugin mine]\nThe keys are wrong\n    at least one is needed'
    ],
    ['a port in use', new Error('Port 4200 is already in use'), 'Port 4200 is already in use'],
    [
      'a host that is not of this machine',
      Object.assign(new Error('listen EADDRNOTAVAIL: address not available 10.9.8.7:4200'), { code: 'EADDRNOTAVAIL', syscall: 'listen' }),
      'listen EADDRNOTAVAIL: address not available 10.9.8.7:4200'
    ],
    [
      'a host without an address',
      Object.assign(new Error('getaddrinfo ENOTFOUND dev.no-such-host.invalid'), { code: 'ENOTFOUND', syscall: 'getaddrinfo' }),
      'getaddrinfo ENOTFOUND dev.no-such-host.invalid'
    ]
  ])('prints %s, and exits with code 1', (_, failure, message) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);

    handleCommandFailure(failure);

    expect(error).toHaveBeenCalledExactlyOnceWith(`✖  ${message}`);
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
    error.mockRestore();
    exit.mockRestore();
  });

  it('throws every error with its stack when DEBUG is set', () => {
    vi.stubEnv('DEBUG', 'xd');
    const failure = new Error('Port 4200 is already in use');

    expect(() => handleCommandFailure(failure)).toThrow(failure);
    vi.unstubAllEnvs();
  });

  it('throws any other error, a defect, with its stack', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const defect = new TypeError('Cannot read properties of undefined');
    const coded = Object.assign(new Error('Command failed: npm i'), { code: 'ERR_CHILD_PROCESS' });

    expect(() => handleCommandFailure(defect)).toThrow(defect);
    expect(() => handleCommandFailure(coded)).toThrow(coded);
    expect(() => handleCommandFailure('text')).toThrow('text');
    // Each address of a host that refused a connection: no build
    const attempts = new AggregateError([new Error('connect ECONNREFUSED ::1:80')]);
    expect(() => handleCommandFailure(attempts)).toThrow(attempts);
    const unnamed = Object.assign(new Error('No stack'), { stack: undefined });
    expect(() => handleCommandFailure(unnamed)).toThrow(unnamed);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
