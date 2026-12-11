#!/usr/bin/env node
import { program } from 'commander';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { addCommand } from './commands/add/add.command';
import { buildCommand } from './commands/build/build.command';
import { generateCommand } from './commands/generate/generate.command';
import { newCommand } from './commands/new/new.command';
import { prerenderCommand } from './commands/prerender/prerender.command';
import { startCommand } from './commands/start/start.command';
import { testCommand } from './commands/test/test.command';

const version = JSON.parse(readFileSync(resolve(import.meta.filename, '..', '../package.json'), 'utf-8')).version;

program
  .name('xd')
  .description('Xaendar CLI')
  .version(version);

program.addCommand(generateCommand());
program.addCommand(addCommand());
program.addCommand(newCommand());
program.addCommand(startCommand());
program.addCommand(buildCommand());
program.addCommand(prerenderCommand());
program.addCommand(testCommand());

/**
 * The system calls of the file system a failure names (`syscall`): the ones taking a path.
 *
 * N.B. Not whatever error names a system call: starting a program (`spawn git`, `spawnSync git`), resolving a host
 * (`getaddrinfo`) and a socket (`connect`, `listen`, `read`, `write`) name theirs too, and fail in a configuration or
 * a plugin, whose line only the stack tells.
 */
const FILE_SYSTEM_CALLS = new Set([
  'access', 'chmod', 'chown', 'copyfile', 'cp', 'lchown', 'link', 'lstat', 'lutime', 'mkdir', 'mkdtemp', 'open', 'opendir', 'readdir', 'readlink', 'realpath',
  'rename', 'rm', 'rmdir', 'scandir', 'stat', 'statfs', 'symlink', 'truncate', 'unlink', 'utime', 'watch'
]);

/**
 * Tells whether an error is a failure of the file system: one naming a system call of {@link FILE_SYSTEM_CALLS}, or
 * a folder read or written as a file (`EISDIR`, whose `read` names no path).
 *
 * @param error - What a command failed with.
 * @returns `true` for a failure of the file system.
 */
function isFileSystemFailure(error: unknown): error is NodeJS.ErrnoException {
  if (!(error instanceof Error)) {
    return false;
  }

  const { code, syscall } = error as NodeJS.ErrnoException;
  return typeof syscall === 'string' && (FILE_SYSTEM_CALLS.has(syscall) || code === 'EISDIR');
}

/*
  A failure of the file system (a folder the user may not write in, a file a command reads that is missing, a path
  leading through a file) is an error of the command, printed as the other ones: its stack tells the user nothing.
  Any other error is a defect, thrown with its stack.
*/
program.parseAsync().catch((error: unknown) => {
  if (!isFileSystemFailure(error)) {
    throw error;
  }

  console.error(`✖  ${error.message}`);
  process.exit(1);
});
