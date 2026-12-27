import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';

/**
 * The folder of the scripts of the release, `schematics/src`.
 */
const SCRIPTS_DIR = resolve(import.meta.dirname, '..');

/**
 * What a script printed, on both its outputs, and how it ended.
 */
export type ScriptResult = {
  /**
   * The exit code.
   */
  status: number | null;

  /**
   * The text printed.
   */
  output: string;
};

/**
 * A repository in a temporary folder, for the scripts of the release to run in.
 */
export type ReleaseRepository = {
  /**
   * The path of its root.
   */
  root: string;

  /**
   * Reads a file, given its path from the root.
   */
  read: (path: string) => string;

  /**
   * Writes a file, given its path from the root, with the folders holding it.
   */
  write: (path: string, content: string | Uint8Array) => void;

  /**
   * Runs a script as the release does, in a process of its own whose working directory is the `schematics` folder:
   * one of `schematics/src`, given its name, or one of the repository, given its absolute path. The variables given are
   * added to its environment.
   */
  run: (script: string, args?: readonly string[], env?: Record<string, string>) => ScriptResult;

  /**
   * Runs git at the root and returns what it prints, trimmed.
   */
  git: (...args: string[]) => string;

  /**
   * Commits every file under a subject and returns the hash of the commit.
   */
  commit: (subject: string) => string;
};

/**
 * The temporary folders created, which {@link removeRepositories} removes.
 */
const folders: string[] = [];

/**
 * Creates a repository in a temporary folder, on `main`, its files in a commit pushed to an `origin` of its own.
 *
 * Its scripts reach nothing of the machine nor of npm: the `npm` they run is the one of `npm.ts`, whose registry is the
 * file `registry.json`, git reads a configuration of its own, and none of its variables comes from the process of the
 * tests, since the ones of a hook name the repository the hook runs for.
 *
 * @param files - The files it holds, their content by their path from its root.
 * @returns The repository.
 */
export function createRepository(files: Record<string, string | Uint8Array>): ReleaseRepository {
  const folder = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-release-')));
  folders.push(folder);
  const root = join(folder, 'repository');
  const bin = join(folder, 'bin');
  mkdirSync(bin);
  // The two names a shell finds the program under, on Linux and on Windows
  const npm = `"${process.execPath}" "${join(import.meta.dirname, 'npm.ts')}" "${join(root, 'registry.json')}"`;
  writeFileSync(join(bin, 'npm'), `#!/bin/sh\nexec ${npm} "$@"\n`, { mode: 0o755 });
  writeFileSync(join(bin, 'npm.cmd'), `@${npm} %*\r\n`);

  const write: ReleaseRepository['write'] = (path, content) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  mkdirSync(join(root, 'schematics'), { recursive: true });
  for (const path in files) {
    write(path, files[path]);
  }

  const gitConfig = join(folder, 'gitconfig');
  writeFileSync(gitConfig, '[user]\n\tname = Release\n\temail = release@example.invalid\n[init]\n\tdefaultBranch = main\n[core]\n\tautocrlf = false\n');
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'))),
    PATH: `${bin}${delimiter}${process.env['PATH']}`,
    GIT_CONFIG_GLOBAL: gitConfig,
    GIT_CONFIG_NOSYSTEM: '1'
  };
  const git: ReleaseRepository['git'] = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf-8', env, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const commit: ReleaseRepository['commit'] = subject => {
    git('add', '--all');
    git('commit', '--quiet', '--allow-empty', '--message', subject);
    return git('rev-parse', 'HEAD');
  };
  const origin = join(folder, 'origin.git');
  git('init', '--quiet', '--bare', origin);
  git('init', '--quiet');
  git('remote', 'add', 'origin', origin);
  commit('The work so far');
  git('push', '--quiet', 'origin', 'main');

  return {
    root,
    write,
    git,
    commit,
    read: path => readFileSync(join(root, path), 'utf-8'),
    run: (script, args = [], variables = {}) => {
      const { status, stdout, stderr } = spawnSync(process.execPath, [resolve(SCRIPTS_DIR, script), ...args], { cwd: join(root, 'schematics'), encoding: 'utf-8', env: { ...env, ...variables } });
      return { status, output: stdout + stderr };
    }
  };
}

/**
 * Removes the repositories created, after each test.
 */
export function removeRepositories(): void {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
}
