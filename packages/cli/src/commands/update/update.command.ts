import { Command, InvalidArgumentError } from 'commander';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { findPackageManager, findPublishedVersion, installPackages } from '../../utils/package-manager/package-manager.utils';
import { unlockPackages, updateVersions } from '../../utils/package-versions/package-versions.utils';
import { readProject } from '../../utils/xaendar-config/xaendar-config.utils';

/**
 * Reads the version given to `xd update`.
 *
 * @param value - The argument.
 * @returns The version, whole or in part, or the tag.
 * @throws {InvalidArgumentError} When it is neither.
 */
function toVersion(value: string): string {
  // Written in a command of the shell: nothing it reads otherwise
  if (!/^\w[\w.-]*$/.test(value)) {
    throw new InvalidArgumentError('Give a version, as 1.6.0 or 1.6, or a tag, as latest.');
  }

  return value;
}

/**
 * The `xd update` command: updates the packages of Xaendar a project depends on, all to the same version, in the
 * `package.json` of the project and of the libraries of a workspace, adding the ones the new version of `@xaendar/core` is
 * installed with, then installs them with the package manager of the project. When the installation fails, or is interrupted, the files are put back as they were.
 *
 * It runs with `npx @xaendar/cli@latest update`, so that a project whose CLI does not have it is updated too: the CLI of
 * the project never takes this command (see `index.ts`).
 *
 * @returns The command.
 */
export function updateCommand(): Command {
  return new Command('update')
    .description('Update the packages of Xaendar of the project, all together')
    .argument('[version]', 'The version, or the tag, to update to: 1.6 is the last 1.6.x', toVersion, 'latest')
    .option('--dry-run', 'Print what would change, writing and installing nothing')
    .action(async (wanted: string, { dryRun }: { readonly dryRun?: boolean }) => {
      const project = readProject(process.cwd());
      const dir = project?.dir ?? process.cwd();
      const files = new Set([dir, ...Object.values(project?.config.libs ?? {}).map(({ root }) => resolve(dir, root))]
        .map(folder => resolve(folder, 'package.json'))
        .filter(path => existsSync(path)));
      if (!files.size) {
        console.error(`✖  No package.json in ${dir}: run the command inside a project.`);
        process.exitCode = 1;
        return;
      }

      const published = findPublishedVersion(wanted, dir);
      if ('error' in published) {
        console.error(`✖  Cannot find the version ${wanted} of Xaendar: ${published.error}`);
        process.exitCode = 1;
        return;
      }

      const { version, peers } = published;
      const originals = new Map<string, string | Buffer>();
      const updates = new Map<string, string>();
      for (const path of files) {
        const original = readFileSync(path, 'utf-8');
        const { text, changes } = updateVersions(original, version, peers);
        if (changes.length) {
          console.log(`●  ${relative(dir, path)}`);
        }

        for (const { name, from, to } of changes) {
          to ? console.log(`   ${name}  ${from ? `${from} → ${to}` : `${to}, added`}`) : console.warn(`⚠  ${name}  ${from}, left as it is: update it by hand`);
        }

        if (text !== original) {
          originals.set(path, original);
          updates.set(path, text);
        }
      }

      if (!updates.size) {
        console.log(`✔  Nothing to update to ${version}`);
        return;
      }

      if (dryRun) {
        return;
      }

      const { manager, lockfile } = findPackageManager(dir);
      if (lockfile) {
        // Its bytes: the one of bun can be binary. Every package manager may have written it when a later step fails
        const original = readFileSync(lockfile);
        originals.set(lockfile, original);
        if (manager === 'npm') {
          updates.set(lockfile, unlockPackages(original.toString()));
        }
      }

      updates.forEach((text, path) => writeFileSync(path, text));
      if (!await installPackages(manager, dir)) {
        originals.forEach((text, path) => writeFileSync(path, text));
        console.error(`✖  ${manager} install failed: the files of the project are back as they were. If it stopped halfway, run ${manager} install to complete node_modules again.`);
        process.exitCode ??= 1;
        return;
      }

      console.log(`✔  Xaendar updated to ${version}. What changed: https://xaendar.eu/en/reference/changelog`);
    });
}
