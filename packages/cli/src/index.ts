#!/usr/bin/env node
import { program } from 'commander';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { addCommand } from './commands/add/add.command';
import { buildCommand } from './commands/build/build.command';
import { extractI18nCommand } from './commands/extract-i18n/extract-i18n.command';
import { generateCommand } from './commands/generate/generate.command';
import { importI18nCommand } from './commands/import-i18n/import-i18n.command';
import { newCommand } from './commands/new/new.command';
import { previewCommand } from './commands/preview/preview.command';
import { prerenderCommand } from './commands/prerender/prerender.command';
import { startCommand } from './commands/start/start.command';
import { testCommand } from './commands/test/test.command';
import { updateCommand } from './commands/update/update.command';
import { findProjectCli } from './utils/project-cli/project-cli.utils';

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
program.addCommand(previewCommand());
program.addCommand(testCommand());
program.addCommand(extractI18nCommand());
program.addCommand(importI18nCommand());
program.addCommand(updateCommand());

/**
 * The system calls of the file system a failure names (`syscall`): the ones taking a path, and the ones of the working
 * folder (`uv_cwd`, failing once the folder the shell is in was removed; `chdir`, once the one entered was).
 *
 * N.B. Not whatever error names a system call: starting a program (`spawn git`, `spawnSync git`), resolving a host
 * (`getaddrinfo`) and a socket (`connect`, `listen`, `read`, `write`) name theirs too, and fail in a configuration or
 * a plugin, whose line only the stack tells.
 */
const FILE_SYSTEM_CALLS = new Set([
  'access', 'chdir', 'chmod', 'chown', 'copyfile', 'cp', 'lchown', 'link', 'lstat', 'lutime', 'mkdir', 'mkdtemp', 'open', 'opendir', 'readdir', 'readlink',
  'realpath', 'rename', 'rm', 'rmdir', 'scandir', 'stat', 'statfs', 'symlink', 'truncate', 'unlink', 'utime', 'uv_cwd', 'watch'
]);

/**
 * The codes (`code`) only a failure of the file system gives, whatever the system call it names: a folder read or
 * written as a file (`EISDIR`), a disk full (`ENOSPC`), a file too large (`EFBIG`), a disk failing (`EIO`). The
 * `read`, `write` and `close` of a file name no path, and a socket names the first two too, failing with other codes
 * (`ECONNRESET`, `EPIPE`).
 *
 * N.B. Not `ENOENT` nor `ENOTDIR`, which a program that cannot be started gives too (`spawnSync git ENOTDIR`, from a
 * working folder through a file), nor a write over quota, which libuv names with no code of its own (`EDQUOT` is not
 * mapped).
 */
const FILE_SYSTEM_CODES = new Set<string | undefined>(['EFBIG', 'EIO', 'EISDIR', 'ENOSPC']);

/**
 * Tells whether an error is a failure of the file system: one naming a system call of {@link FILE_SYSTEM_CALLS}, or
 * any system call with a code of {@link FILE_SYSTEM_CODES} (a file written on a full disk, a folder read as a file).
 *
 * @param error - What a command failed with.
 * @returns `true` for a failure of the file system.
 */
function isFileSystemFailure(error: unknown): error is NodeJS.ErrnoException {
  if (!(error instanceof Error)) {
    return false;
  }

  const { code, syscall } = error as NodeJS.ErrnoException;
  return typeof syscall === 'string' && (FILE_SYSTEM_CALLS.has(syscall) || FILE_SYSTEM_CODES.has(code));
}

/*
  The CLI of the project runs the command when it has one of its own (see `findProjectCli`): its module reads the same
  arguments. But for `update`, which the one of the project, to be replaced, may not have or do as the new one does.
*/
const projectCli = process.argv[2] === 'update' ? undefined : findProjectCli(import.meta.filename);
const command = projectCli ? import(pathToFileURL(projectCli).href) : program.parseAsync();

/*
  A failure of the file system (a folder the user may not write in, a file a command reads that is missing, a path
  leading through a file, a full disk) is an error of the command, printed as the other ones: its stack tells the user
  nothing. Any other error is a defect, thrown with its stack.
*/
command.catch((error: unknown) => {
  if (!isFileSystemFailure(error)) {
    throw error;
  }

  console.error(`✖  ${error.message}`);
  process.exit(1);
});
