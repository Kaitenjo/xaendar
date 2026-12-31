import { existsSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import type { XaendarConfig } from '../../../types/xaendar-config.type';
import { toJson } from '../../../utils/library/library.utils';
import { addPackages, createProjectWriter, pinPackages } from '../../../utils/project-writer/project-writer.utils';
import { enterProject } from '../../../utils/xaendar-config/xaendar-config.utils';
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
 * `src/bootstrap.ts`, and the packages that module imports, `@xaendar/pwa` and `@xaendar/reactivity`, installed. A file which exists is left as it is.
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

  // Imported here alone: the other packages xd add sets up need no Vite
  const { resolveConfig } = await import('vite');
  const { root, publicDir } = await resolveConfig({}, 'build');
  const { name = 'app' }: { name?: string } = JSON.parse(readFileSync(resolve(project.dir, 'package.json'), 'utf-8'));
  const writer = createProjectWriter(project.dir);
  const { create, write, written } = writer;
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
  const imported = await importPwa(resolve(root, 'bootstrap.ts'), write);
  const installed = await addPackages(project.dir, writer, { dependencies: pinPackages(['@xaendar/pwa', '@xaendar/reactivity']) });
  console.log(`${installed ? '✔  Service worker and web app manifest added' : '●  Files written'}:\n${written.map(path => `   ${path}`).join('\n')}`);
  if (!imported) {
    console.log("●  Import './pwa' from the module starting the application, once loadSignals() ran: it registers the service worker.");
  }

  console.log(`●  Add the icons of the application, icon-192.png and icon-512.png, to ${relative(project.dir, publicFolder)}: browsers offer to install it only with them.`);
  console.log(`●  Tell the user when a new version is ready: @if (updateAvailable()) with a button calling updates.apply(), both from pwa.ts. The service worker runs in a build: xd build, then ${config.ssr ? 'npm run serve' : 'xd preview'}.`);
}

/**
 * Imports `pwa.ts` from the module starting the application, after its other imports, written as the last of them: with its
 * quotes, and a semicolon if it has one.
 *
 * @param path - The path of the module.
 * @param write - Writes a file.
 * @returns A promise of whether the module imports it, `false` for a project without that module, or with no import in it.
 */
async function importPwa(path: string, write: (path: string, content: string) => void): Promise<boolean> {
  if (!existsSync(path)) {
    return false;
  }

  // Imported here alone, as Vite is
  const { default: typescript } = await import('typescript');
  const text = readFileSync(path, 'utf-8');
  // The import() of a module too
  if (typescript.preProcessFile(text, true, true).importedFiles.some(({ fileName }) => /^\.\/pwa(?:\.ts)?$/.test(fileName))) {
    return true;
  }

  // Read as TypeScript does: only it tells where an import without a semicolon ends
  const last = typescript.createSourceFile(path, text, typescript.ScriptTarget.Latest, true).statements.findLast(typescript.isImportDeclaration);
  if (!last) {
    return false;
  }

  // A comment beside the import stays with it
  const end = typescript.getTrailingCommentRanges(text, last.end)?.at(-1)?.end ?? last.end;
  const quote = last.moduleSpecifier.getText()[0];
  const semicolon = text[last.end - 1] === ';' ? ';' : '';
  write(path, `${text.slice(0, end)}\nimport ${quote}./pwa${quote}${semicolon}${text.slice(end)}`);
  return true;
}
