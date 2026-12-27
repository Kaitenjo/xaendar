import { readdirSync, readFileSync } from 'node:fs';
import type { PackageJson } from 'type-fest';

/**
 * The folder of the sources of the packages. The scripts run from the `schematics` directory.
 */
const PACKAGES_DIR = '../packages';

/**
 * The projects, by the name of their folder, that are built and not published to npm: the VS Code extension goes to the
 * Marketplace (`vsce publish`).
 */
const EXCLUDED_PROJECTS = ['vscode-client'];

/**
 * Tells whether a project built is published to npm.
 *
 * @param project - The name of its folder.
 * @returns `true` when it is.
 */
export function isPublished(project: string): boolean {
  return !EXCLUDED_PROJECTS.includes(project);
}

/**
 * Reads the packages of the repository a release publishes to npm, from their sources: nothing needs to be built.
 *
 * @returns Their `package.json`, in the order of their folders.
 */
export function readPublishedPackages(): PackageJson[] {
  return readdirSync(PACKAGES_DIR)
    .filter(isPublished)
    .map(project => JSON.parse(readFileSync(`${PACKAGES_DIR}/${project}/package.json`, { encoding: 'utf-8' })) as PackageJson)
    .filter(packageJson => !packageJson.private);
}
