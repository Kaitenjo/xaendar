import { escapeControls } from '@xaendar/internals';
import { stripVTControlCharacters } from 'node:util';

/**
 * The system calls of the file system a failure names (`syscall`): the ones taking a path, and the ones of the working
 * folder (`uv_cwd`, failing once the folder the shell is in was removed; `chdir`, once the one entered was).
 *
 * N.B. Not whatever error names a system call: starting a program (`spawn git`, `spawnSync git`) and a socket (`connect`,
 * `read`, `write`) name theirs too, and fail in a configuration or a plugin, whose line only the stack tells.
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
function isFileSystemFailure(error: Error): boolean {
  const { code, syscall } = error as NodeJS.ErrnoException;
  return typeof syscall === 'string' && (FILE_SYSTEM_CALLS.has(syscall) || FILE_SYSTEM_CODES.has(code));
}

/**
 * The system calls (`syscall`) failing when the server cannot listen on the address of the configuration: a host that has no address
 * or is not of this machine, a port only an administrator opens. The message names the address, the stack the frames of Node alone.
 */
const LISTEN_CALLS = new Set<string | undefined>(['getaddrinfo', 'listen']);

/**
 * The frames of a stack, each with its place in a file or one of the two V8 writes without it (`(<anonymous>)`, `(index 0)`): a line of
 * a message may begin as they do.
 */
const STACK_FRAMES = /^ +at .*(?::\d+:\d+\)?|\((?:<anonymous>|index \d+)\))(?:\n|$)/gm;

/**
 * The name Vite gives the module it writes the configuration of the project in, compiled, to load it: its own name, then the time.
 * The module is removed once loaded, and its lines are not the ones of the configuration.
 */
const COMPILED_CONFIG = /(?:node_modules[\\/]\.vite-temp[\\/])?([^\\/\s]+)\.timestamp-\d+-[\da-f]+\.mjs/;

/**
 * Tells whether an error is one of the engine, which a mistake in the code of a plugin gives, not one the plugin throws.
 *
 * @param error - The error.
 * @returns `true` for a `TypeError` or the like.
 */
function isDefect(error: unknown): boolean {
  return error instanceof TypeError || error instanceof ReferenceError || error instanceof RangeError;
}

/**
 * Tells what a build failed for, as the bundler describes it: the plugin, the file and the code of each error, without the frames
 * of the bundler and of the plugins. A defect of a plugin (a `TypeError`, a `ReferenceError`…) keeps them: they alone tell where it is.
 *
 * @param error - What the command failed with.
 * @returns The description, `undefined` when the error is not the one of a build, which holds each error in `errors`.
 */
function describeBuildFailure(error: Error & { readonly errors?: unknown }): string | undefined {
  const { errors } = error;
  // The error of several attempts at one thing, such as connecting to each address of a host, holds them in `errors` too
  if (!Array.isArray(errors) || error instanceof AggregateError) {
    return undefined;
  }

  const message = stripVTControlCharacters(error.message);
  return (errors.some(isDefect) ? message : message.replace(STACK_FRAMES, '').replace(/^(?:Rolldown)?Error: /gm, '')).trimEnd();
}

/**
 * Tells what the Vite configuration of the project failed for: an error its code threw, while it was loaded or in a hook of a plugin
 * written in it, or a module it imports that is missing.
 *
 * @param error - What the command failed with.
 * @returns The description, naming the configuration, `undefined` when the error comes from elsewhere.
 */
function describeConfigFailure({ name, message, stack = '' }: Error): string | undefined {
  const [module, config] = COMPILED_CONFIG.exec(message) ?? COMPILED_CONFIG.exec(stack) ?? [];
  if (!module) {
    return undefined;
  }

  return message.includes(module) ? message.replaceAll(module, config) : `${config}: ${name}: ${message}`;
}

/**
 * Tells what a plugin refuses in the configuration of the project before anything is built, such as a stylesheet of `tokens`
 * that is missing. Vite writes the plugin and its hook on the error.
 *
 * @param error - What the command failed with.
 * @returns The description, naming the plugin as the bundler does, `undefined` when the error comes from elsewhere or is a defect.
 */
function describeRefusedConfig(error: Error & { readonly plugin?: string, readonly hook?: string }): string | undefined {
  return (error.hook === 'config' || error.hook === 'configResolved') && !isDefect(error) ? `[plugin ${error.plugin}] ${error.message}` : undefined;
}

/**
 * Tells what a command failed for, when its user can solve it: a failure of the file system, an error in the code or in the
 * configuration of the project, an address the server cannot listen on.
 *
 * @param error - What the command failed with.
 * @returns The message, `undefined` for a defect.
 */
function describeFailure(error: unknown): string | undefined {
  if (!(error instanceof Error)) {
    return undefined;
  }

  // The error of the build tools for a project or a library that cannot be built as it is written, told by its name: its class
  // would load them, Vite included, at the start of every command. A port in use is an error of Vite with nothing but its message
  if (error.name === 'XaendarPluginError' || isFileSystemFailure(error) || LISTEN_CALLS.has((error as NodeJS.ErrnoException).syscall) || /^Port \d+ is already in use$/.test(error.message)) {
    return error.message;
  }

  return describeBuildFailure(error) ?? describeConfigFailure(error) ?? describeRefusedConfig(error);
}

/**
 * Handles the error a command fails with. One its user can solve (see {@link describeFailure}) is printed as the other ones of the
 * command: the stack, whose frames are the ones of Node, Vite and the CLI, tells the user nothing and hides the message. Any other
 * error is a defect, thrown with its stack, as every error is when the variable `DEBUG` is set.
 *
 * The message quotes the files of others: the colors the bundler gives it are taken off, and any other control character is
 * written as an escape (see `escapeControls`).
 *
 * @param error - What the command failed with.
 * @throws The error, when it is a defect or `DEBUG` is set.
 */
export function handleCommandFailure(error: unknown): void {
  const message = process.env['DEBUG'] ? undefined : describeFailure(error);
  if (message === undefined) {
    throw error;
  }

  console.error(`✖  ${escapeControls(stripVTControlCharacters(message))}`);
  process.exit(1);
}
