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

/**
 * Handles the error a command fails with. A failure of the file system (a folder the user may not write in, a file a
 * command reads that is missing, a path leading through a file, a full disk) is an error of the command, printed as the
 * other ones: its stack tells the user nothing. Any other error is a defect, thrown with its stack.
 *
 * @param error - What the command failed with.
 * @throws The error, when it is a defect.
 */
export function handleCommandFailure(error: unknown): void {
  if (!isFileSystemFailure(error)) {
    throw error;
  }

  console.error(`✖  ${error.message}`);
  process.exit(1);
}
