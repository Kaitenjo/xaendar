import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { constants } from 'node:os';
import { dirname, resolve } from 'node:path';
import type { PackageManager } from '../../types/package-manager.type';

/**
 * The file each package manager locks the versions it installed in: the one of npm last, since `xd new` installs with npm
 * and leaves it in a project installed by another one afterwards.
 */
const LOCKFILES: readonly (readonly [file: string, manager: PackageManager])[] = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['package-lock.json', 'npm']
];

/**
 * Finds the package manager of a project, with its lockfile: the one whose lockfile is the nearest, walking up from its folder to the root
 * of its repository, as a project inside a monorepo is installed by the one of the monorepo.
 *
 * @param dir - The absolute path of the folder of the project.
 * @returns The package manager and the path of the lockfile: npm, without one, when no lockfile is found.
 */
export function findPackageManager(dir: string): { readonly manager: PackageManager, readonly lockfile?: string } {
  let folder = dir;
  while (true) {
    const lockfile = LOCKFILES.find(([file]) => existsSync(resolve(folder, file)));
    if (lockfile) {
      return { manager: lockfile[1], lockfile: resolve(folder, lockfile[0]) };
    }

    const parent = dirname(folder);
    if (parent === folder || existsSync(resolve(folder, '.git'))) {
      return { manager: 'npm' };
    }

    folder = parent;
  }
}

/**
 * How each package manager installs what the `package.json` a command has just changed asks for, writing its lockfile. In a CI
 * pnpm and yarn from its second version refuse a lockfile to change unless told: the first version of yarn ignores the option.
 *
 * pnpm, from its version 11, installs every package and then fails when one has a script the user has not decided about
 * (`strictDepBuilds`), such as the one of the esbuild of Storybook: the installation succeeded, and pnpm still tells which
 * scripts wait for `pnpm approve-builds`.
 */
const INSTALL_COMMANDS: Readonly<Record<PackageManager, string>> = {
  npm: 'npm install',
  pnpm: 'pnpm install --no-frozen-lockfile --config.strict-dep-builds=false',
  yarn: 'yarn install --no-immutable',
  bun: 'bun install'
};

/**
 * The signals ending a command from outside: the terminal closed, Ctrl+C, the end asked by another program.
 */
const INTERRUPTIONS = ['SIGHUP', 'SIGINT', 'SIGTERM'] as const;

/**
 * Installs the dependencies of a project whose `package.json` a command has changed, showing what the package manager prints.
 *
 * A signal ending the command ends the package manager alone: the installation has failed, and the command goes on to put its
 * files back or to tell what is left to do. The exit code is then the one a shell gives a command ended by that signal (`130`
 * for Ctrl+C), which the caller leaves as it is.
 *
 * @param manager - The package manager.
 * @param dir - The folder of the project.
 * @returns A promise of whether it succeeded, resolved once the package manager has ended.
 */
export async function installPackages(manager: PackageManager, dir: string): Promise<boolean> {
  const command = INSTALL_COMMANDS[manager];
  let interruption: NodeJS.Signals | undefined;
  const interrupt = (signal: typeof INTERRUPTIONS[number]): void => {
    interruption = signal;
    // The terminal sends the others to the package manager too, which would take a second one as the order to leave its work halfway
    if (signal === 'SIGTERM') {
      child.kill(signal);
    }
  };

  // Before the package manager starts: a signal sent in between would end the command, its files left as it wrote them
  INTERRUPTIONS.forEach(signal => process.on(signal, interrupt));
  // Through the shell, as on Windows a package manager is a script the system does not run by itself. The other ones become the package
  // manager (`exec`): a signal sent to a shell waiting for it would leave it running alone
  const child = spawn(process.platform === 'win32' ? command : `exec ${command}`, { cwd: dir, env: toShellEnv(), shell: true, stdio: 'inherit' });
  // A program that cannot be started has no exit code
  const [status, endedBy] = await once(child, 'close').catch(() => [null, null]) as [status: number | null, endedBy: NodeJS.Signals | null];
  INTERRUPTIONS.forEach(signal => process.off(signal, interrupt));
  // The end of the package manager can be told before the signal both received
  const signal = interruption ?? endedBy;
  if (status !== 0 && signal) {
    process.exitCode = 128 + constants.signals[signal];
  }

  return status === 0;
}

/**
 * Gives the variables of a package manager run through the shell in the folder of a project: the ones of the command, and the
 * one making `cmd.exe` look for a program in the `PATH` alone, as the other shells do, instead of in that folder first, where
 * an `npm.cmd` of the project would run in place of npm.
 *
 * @returns The variables.
 */
function toShellEnv(): NodeJS.ProcessEnv {
  return { ...process.env, NoDefaultCurrentDirectoryInExePath: '1' };
}

/**
 * A version as `npm view` writes it, asked for its peers too: the version alone when it has none.
 */
type PublishedVersion = string | { readonly version: string, readonly peerDependencies?: Readonly<Record<string, string>> };

/**
 * Asks the registry which version of the packages a tag or a version stands for, every package of Xaendar having the same
 * one, and which other ones `@xaendar/core` of that version leaves the project to install (its peers).
 *
 * It is asked through npm, which comes with Node.js, so that the registry and the credentials the user configured apply.
 *
 * @param wanted - The tag (`latest`), the version or a part of it (`1.5`, `1`: the highest version beginning with it), holding
 *   letters, digits, dots, dashes and underscores alone, since it is written in a command.
 * @param dir - The folder of the project, whose `.npmrc` applies.
 * @returns The version and the packages of Xaendar core is installed with, or the message of the failure.
 */
export function findPublishedVersion(wanted: string, dir: string): { readonly version: string, readonly peers: readonly string[] } | { readonly error: string } {
  const { status, stdout, stderr } = spawnSync(`npm view @xaendar/core@${wanted} version peerDependencies --json`, { cwd: dir, env: toShellEnv(), shell: true, encoding: 'utf-8' });
  if (status === 0 && stdout.trim()) {
    // One version, or the list of the ones matching, the highest last: a part of a version matches no pre-release
    const found: PublishedVersion | readonly PublishedVersion[] = JSON.parse(stdout);
    const last = [found].flat().at(-1);
    if (last) {
      const { version, peerDependencies = {} } = typeof last === 'string' ? { version: last } : last;
      return { version, peers: Object.keys(peerDependencies).filter(name => name.startsWith('@xaendar/')) };
    }
  }

  // A version never published gives nothing with some versions of npm, an error with others
  return { error: stderr.trim() || `No version ${wanted} of the packages is published` };
}
