import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { resolveConfig } from 'vite';
import type { XaendarConfig } from '../../../types/xaendar-config.type';
import { toJson } from '../../../utils/library/library.utils';
import { findPackageManager, installPackages } from '../../../utils/package-manager/package-manager.utils';
import { enterProject } from '../../../utils/xaendar-config/xaendar-config.utils';
import { readCliVersion } from '../../new/structure/structure';
import { manifestWebmanifest } from '../templates/manifest-webmanifest/manifest-webmanifest';
import { offlineHtml } from '../templates/offline-html/offline-html';
import { pwaTs } from '../templates/pwa-ts/pwa-ts';

/**
 * The page a project rendering on the server shows without the network, in its public folder.
 */
const OFFLINE_PAGE = 'offline.html';

/**
 * Makes the project holding the working directory installable and usable offline: the `pwa` of its `xaendar.json`, its web app
 * manifest, the page shown offline when it renders on the server, `src/pwa.ts`, which registers the service worker, imported by
 * `src/bootstrap.ts`, and the package `@xaendar/pwa`, installed. A file which exists is left as it is.
 *
 * Exits the process with code `1`, writing nothing, when no `xaendar.json` holds the working directory or it has a `pwa` already.
 *
 * @returns A promise resolving once the project is written and its packages installed.
 */
export async function addPwa(): Promise<void> {
  const project = enterProject();
  if (!project) {
    console.error('✖  No xaendar.json found: run xd add pwa inside a project.');
    process.exit(1);
  }

  if (project.config.pwa !== undefined) {
    console.error(`✖  ${project.configPath} has "pwa" already.`);
    process.exit(1);
  }

  const { root, publicDir } = await resolveConfig({}, 'build');
  const packagePath = resolve(project.dir, 'package.json');
  const packageText = readFileSync(packagePath, 'utf-8');
  const packageJson: { name?: string, dependencies?: Record<string, string> } = JSON.parse(packageText);
  const name = packageJson.name ?? 'app';
  const written = new Array<string>();
  const write = (path: string, content: string): void => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content, 'utf-8');
    written.push(relative(project.dir, path));
  };
  const create = (path: string, content: string): void => {
    if (!existsSync(path)) {
      write(path, content);
    }
  };

  const configText = readFileSync(project.configPath, 'utf-8');
  const config: XaendarConfig = JSON.parse(configText);
  config.pwa = config.ssr ? { offline: OFFLINE_PAGE } : true;
  write(project.configPath, toJson(config, configText));
  // A project without a public folder (`publicDir: false`) has the one Vite reads by default
  const publicFolder = publicDir || resolve(root, 'public');
  create(join(publicFolder, 'manifest.webmanifest'), manifestWebmanifest(name));
  if (config.ssr) {
    create(join(publicFolder, OFFLINE_PAGE), offlineHtml(name));
  }

  create(resolve(root, 'pwa.ts'), pwaTs());
  const imported = importPwa(resolve(root, 'bootstrap.ts'), write);
  if (!packageJson.dependencies?.['@xaendar/pwa']) {
    const dependencies = Object.entries({ ...packageJson.dependencies, '@xaendar/pwa': `^${readCliVersion()}` });
    packageJson.dependencies = Object.fromEntries(dependencies.sort(([a], [b]) => a < b ? -1 : 1));
    write(packagePath, toJson(packageJson, packageText));
    const { manager } = findPackageManager(project.dir);
    if (!installPackages(manager, project.dir)) {
      console.error(`✖  ${manager} install failed: run it again to install @xaendar/pwa.`);
      process.exitCode = 1;
    }
  }

  console.log(`✔  Service worker and web app manifest added:\n${written.map(path => `   ${path}`).join('\n')}`);
  if (!imported) {
    console.log("●  Import './pwa' from the module starting the application, once loadSignals() ran: it registers the service worker.");
  }

  console.log(`●  Add the icons of the application, icon-192.png and icon-512.png, to ${relative(project.dir, publicFolder)}: browsers offer to install it only with them.`);
  console.log('●  Tell the user when a new version is ready: @if (updateAvailable()) with a button calling updates.apply(), both from pwa.ts. The service worker runs in a build: xd build, then xd preview.');
}

/**
 * Imports `pwa.ts` from the module starting the application, after its other imports.
 *
 * @param path - The path of the module.
 * @param write - Writes a file.
 * @returns Whether the module imports it, `false` for a project without that module, or with no import in it.
 */
function importPwa(path: string, write: (path: string, content: string) => void): boolean {
  const text = existsSync(path) ? readFileSync(path, 'utf-8') : '';
  if (/['"]\.\/pwa['"]/.test(text)) {
    return true;
  }

  const last = Array.from(text.matchAll(/^import\s[^;]*;/gm)).at(-1);
  if (!last) {
    return false;
  }

  const end = last.index + last[0].length;
  write(path, `${text.slice(0, end)}\nimport './pwa';${text.slice(end)}`);
  return true;
}
