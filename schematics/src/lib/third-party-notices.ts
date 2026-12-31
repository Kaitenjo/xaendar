import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { Options } from 'tsup';
import type { PackageJson } from 'type-fest';

/**
 * The file listing the packages of others a bundle holds, with their licenses. It goes beside the bundle.
 */
export const NOTICES_FILE = 'THIRD-PARTY-NOTICES.txt';

/**
 * The files of a package holding its license, or the ones of the code it holds itself (the `ThirdPartyNoticeText.txt` of
 * TypeScript).
 */
const LICENSE_FILES = /^(?:licen[cs]e|copying|notice|third-?party-?notice)/i;

/**
 * The packages published with the code of another one already in their files, which esbuild cannot tell, and without its
 * license: the one it is, installed in the same `node_modules`.
 */
const EMBEDDED_PACKAGES: Readonly<Record<string, string>> = {
  'vscode-uri': 'path-browserify'
};

/**
 * The line between a package and the next one.
 */
const SEPARATOR = '='.repeat(80);

/**
 * A plugin of esbuild, as tsup takes it.
 */
type EsbuildPlugin = NonNullable<Options['esbuildPlugins']>[number];

/**
 * Finds the folder of the package a file belongs to.
 *
 * @param path - The path of the file.
 * @returns The folder, in the last `node_modules` of the path, or `undefined` for a file of the repository.
 */
function findPackageFolder(path: string): string | undefined {
  return /^.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+/.exec(path)?.[0];
}

/**
 * Creates the plugin of esbuild that collects the packages a build bundles: only the ones the bundle holds code of,
 * the modules left out of it needing no notice.
 *
 * @param folders - Where the folders of the packages are added.
 * @returns The plugin.
 */
export function collectBundledPackages(folders: Set<string>): EsbuildPlugin {
  return {
    name: 'xaendar-third-party-notices',
    setup(build) {
      const { initialOptions } = build;
      initialOptions.metafile = true;
      build.onEnd(({ metafile }) => {
        for (const { inputs } of Object.values(metafile?.outputs ?? {})) {
          for (const [path, { bytesInOutput }] of Object.entries(inputs)) {
            const folder = bytesInOutput > 0 && findPackageFolder(resolve(initialOptions.absWorkingDir ?? '.', path));
            if (folder) {
              folders.add(folder);
            }
          }
        }
      });
    }
  };
}

/**
 * Reads the `package.json` of a package.
 *
 * @param folder - The folder of the package.
 * @returns Its content.
 */
function readPackageJson(folder: string): PackageJson {
  return JSON.parse(readFileSync(join(folder, 'package.json'), 'utf-8')) as PackageJson;
}

/**
 * Finds the folder of the package another one holds the code of (see {@link EMBEDDED_PACKAGES}).
 *
 * @param folder - The folder of the package holding it.
 * @returns The folder in a list, empty for a package holding its own code alone.
 */
function findEmbeddedPackages(folder: string): string[] {
  const embedded = EMBEDDED_PACKAGES[readPackageJson(folder).name!];
  return embedded ? [join(dirname(folder), embedded)] : [];
}

/**
 * Writes the notice of a package: its name, its version and the text of its licenses.
 *
 * @param folder - The folder of the package.
 * @returns The notice, starting with the name of the package.
 * @throws If the package holds no license: its code cannot be published without knowing which one it has.
 */
function createNotice(folder: string): string {
  const { name, version, license } = readPackageJson(folder);
  const files = readdirSync(folder).filter(file => LICENSE_FILES.test(file)).sort();
  if (!files.length) {
    throw new Error(`${name}@${version} is bundled, but its folder holds no license to publish with it`);
  }

  const texts = files.map(file => readFileSync(join(folder, file), 'utf-8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim());
  return `${name} ${version} (${license})\n\n${texts.join('\n\n')}\n`;
}

/**
 * Writes the licenses of the packages of others a bundle holds into {@link NOTICES_FILE}, in alphabetical order: theirs
 * (MIT, ISC, BSD, Apache-2.0…) ask that their text goes with the code, which a bundle takes out of the package.
 *
 * @param folders - The folders of the packages, from {@link collectBundledPackages}.
 * @param outDir - The folder to write the file into.
 * @param ownNotices - The notices of the code of others the published files hold copied from no package, written as
 *   {@link createNotice} does.
 * @throws If a package holds no license, or the one another holds the code of is not installed.
 */
export function writeNotices(folders: ReadonlySet<string>, outDir: string, ownNotices: readonly string[] = []): void {
  const all = Array.from(folders).flatMap(folder => [folder, ...findEmbeddedPackages(folder)]);
  // A package found in two folders at the same version has one notice. By code unit: the order is the same on every computer
  const notices = Array.from(new Set([...all.map(createNotice), ...ownNotices])).sort();
  const introduction = 'The files published here hold code of the packages below, each under its own license.\n';
  writeFileSync(join(outDir, NOTICES_FILE), [introduction, ...notices].join(`\n${SEPARATOR}\n\n`), 'utf-8');
}
