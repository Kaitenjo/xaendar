import type { VersionChange } from '../../types/version-change.type';

/**
 * A package of Xaendar with its version in a `package.json`: the dependencies of every kind, and the versions its
 * `overrides` or `resolutions` impose.
 */
const DECLARED_VERSION = /"(@xaendar\/[\w.-]+)"(\s*:\s*)"([^"]*)"/g;

/**
 * A version `xd update` replaces: one alone, whole or in part (`1`, `1.5`), after an operator.
 */
const REPLACED_VERSION = /^(\^|~|>=|=)?\s*v?\d+(?:\.\d+){0,2}(?:-[\w.-]+)?$/;

/**
 * Updates the versions of the packages of Xaendar in the text of a `package.json`, all to the same one, since each release
 * publishes them together and they work only with each other. The rest of the text, its format included, stays as it is.
 *
 * @param text - The text of the file.
 * @param version - The version to update to.
 * @returns The new text and the dependencies found whose version is not the one asked for.
 */
export function updateVersions(text: string, version: string): { readonly text: string, readonly changes: readonly VersionChange[] } {
  const changes = new Array<VersionChange>();
  const updated = text.replace(DECLARED_VERSION, (declaration, name: string, separator: string, from: string) => {
    const match = REPLACED_VERSION.exec(from);
    if (!match) {
      changes.push({ name, from });
      return declaration;
    }

    const to = `${match[1] ?? ''}${version}`;
    if (to === from) {
      return declaration;
    }

    changes.push({ name, from, to });
    return `"${name}"${separator}"${to}"`;
  });

  return { text: updated, changes };
}

/**
 * A package of Xaendar installed, by its path in the lockfile of npm.
 */
const INSTALLED_PACKAGE = /(?:^|\/)node_modules\/@xaendar\/[^/]+$/;

/**
 * Removes the packages of Xaendar from the lockfile of npm, which then chooses their versions again, all together: it
 * would refuse the new ones otherwise (`ERESOLVE`), as some ask for the exact version of others that no `package.json`
 * names, which the lockfile keeps at the old one. The other packages stay locked.
 *
 * @param text - The text of the `package-lock.json`.
 * @returns The new text: the same one when it holds none, or is no JSON, which npm reports by itself.
 */
export function unlockPackages(text: string): string {
  let lockfile: { packages?: Record<string, { link?: boolean }> };
  try {
    lockfile = JSON.parse(text);
  } catch {
    return text;
  }

  const { packages = {} } = lockfile;
  // A link leads to a package of the repository itself, which no version is chosen for
  const locked = Object.keys(packages).filter(path => INSTALLED_PACKAGE.test(path) && !packages[path].link);
  locked.forEach(path => Reflect.deleteProperty(packages, path));
  return locked.length ? `${JSON.stringify(lockfile, null, 2)}\n` : text;
}
