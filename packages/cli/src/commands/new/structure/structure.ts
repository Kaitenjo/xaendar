import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PackageJson } from 'type-fest';
import type { Entry } from '../../../types/entry.type';
import { addLibraryPaths, addLibraryToConfig, LIBRARIES_FOLDER } from '../../../utils/library/library.utils';
import { buildLibraryStructure } from '../../generate/library/library-structure/library-structure';
import { workspaceRootHtml } from '../../generate/library/templates/workspace-root-html/workspace-root-html';
import { bootstrapTs } from '../templates/bootstrap-ts/bootstrap-ts';
import { serializeCatalog } from '../../../utils/i18n-catalog/i18n-catalog.utils';
import { gitignore } from '../templates/gitignore/gitignore';
import { i18nRootHtml } from '../templates/i18n-root-html/i18n-root-html';
import { i18nServerTs } from '../templates/i18n-server-ts/i18n-server-ts';
import { NEW_SOURCE_LOCALE, NEW_TRANSLATION, newI18nConfig } from '../templates/i18n-config/i18n-config';
import { indexHtml } from '../templates/index-html/index-html';
import { mainTs } from '../templates/main-ts/main-ts';
import { packageJson } from '../templates/package-json/package-json';
import { runtimeBootstrapTs } from '../templates/runtime-bootstrap-ts/runtime-bootstrap-ts';
import { runtimeEntryServerTs } from '../templates/runtime-entry-server-ts/runtime-entry-server-ts';
import { runtimeRootHtml } from '../templates/runtime-root-html/runtime-root-html';
import { runtimeRootTs } from '../templates/runtime-root-ts/runtime-root-ts';
import { runtimeServerTs } from '../templates/runtime-server-ts/runtime-server-ts';
import { styles } from '../templates/styles/styles';
import { tsconfigJson } from '../templates/tsconfig-json/tsconfig-json';
import { viteConfigTs } from '../templates/vite-config-ts/vite-config-ts';
import { xaendarJson } from '../templates/xaendar-json/xaendar-json';
import type { ProjectContext } from '../types/project-context.type';
import type { ProjectRendering } from '../types/project-rendering.type';

/**
 * Reads the current Xaendar version from the CLI's own `package.json`.
 * Used to pin the generated project's dependencies to the same version.
 *
 * @returns The version.
 */
export function readCliVersion(): string {
  try {
    const cliPackageJson: PackageJson = JSON.parse(readFileSync(findCliPackageJsonPath(), 'utf8'));

    /*
      This should never happen since the CLI's own package.json must have a version field
      If it doesn't, something went wrong during the last publish process
    */
    if (!cliPackageJson.version) {
      throw 'Unable to determine Xaendar CLI version.';
    }
    return cliPackageJson.version;
  } catch (error) {
    console.error('Error reading Xaendar CLI version:', error);
    process.exit(1);
  }
}

/**
 * Locates the CLI's own `package.json` by walking up from the running
 * module's directory until one is found.
 *
 * The distance to it varies by how the CLI is running: bundled for
 * publishing (`dist/index.js`, one level below the package root) or
 * executed directly from source via `tsx` (nested several levels below
 * `packages/cli/`, e.g. under `src/commands/new/structure/`). No other
 * `package.json` exists in between in either case, so the first one found
 * walking up is always the CLI's.
 */
function findCliPackageJsonPath(): string {
  let dir = import.meta.dirname;

  while (true) {
    const candidate = resolve(dir, 'package.json');
    if (existsSync(candidate)) {
      return candidate;
    }

    const parent = resolve(dir, '..');
    if (parent === dir) {
      throw new Error('Unable to locate the CLI package.json.');
    }
    
    dir = parent;
  }
}

/**
 * Builds the complete list of resolved entries (files and directories)
 * that make up a new Xaendar project.
 *
 * All template functions are called here with the appropriate arguments
 * so that the scaffolder receives plain strings and never has to know
 * which parameters each file needs.
 *
 * The project also gets its `.gitignore`, leaving out of Git what its commands write (packages, builds, coverage).
 *
 * The rendering of the project is handed to the templates depending on it, and adds its own files: a project rendering
 * its pages on the server also gets its server, `server.ts`, and the module rendering a page, `src/entry-server.ts`; a
 * project with a router its table, `src/app.routes.ts`, its home page, and the `bootstrap.ts` and the root template
 * of its rendering.
 *
 * A project with `i18n` (`xd new --i18n`) also declares its languages in `xaendar.json` (English, translated into Italian), holds
 * their empty catalogs in `locale`, depends on `@xaendar/i18n`, and its root template marks messages, with an `i18n` element and a
 * `@plural`; rendering on the server, its `server.ts` serves each language under its prefix (see `i18nServerTs`). In the mode
 * `runtime` (`xd new --i18n runtime`) the application holds every language: `bootstrap.ts` and `entry-server.ts` start them (see
 * `runtimeBootstrapTs`, `runtimeEntryServerTs`), the root component changes the one shown (see `runtimeRootTs`), and one process
 * serves them all (see `runtimeServerTs`).
 *
 * The project of a new workspace (`xd generate library`) also gets its library, in `libraries/<folder>`: `xaendar.json`
 * declares it in its `libs`, `tsconfig.json` leads the name of its package to its sources, and the root component
 * renders its example component.
 *
 * @param context - The project context collected from the `new` command options.
 * @returns An ordered array of {@link Entry} values ready to be
 *   written to disk by the scaffolder.
 */
export function buildStructure(context: ProjectContext): Entry[] {
  const version = readCliVersion();
  const { name, style, library, i18n } = context;
  // A project with i18n depends on @xaendar/i18n, whose compiler extension the build of each language needs
  const rendering: ProjectRendering = i18n ? { ...context.rendering, packages: [...context.rendering.packages ?? [], '@xaendar/i18n'] } : context.rendering;
  const componentName = `${name}-root`;
  const runtime = i18n === 'runtime';
  const routed = !!rendering.rootTemplate;
  const server = !!rendering.ssr;

  let xaendar = xaendarJson(name, style, rendering, i18n && newI18nConfig(i18n, routed));
  let tsconfig = tsconfigJson(rendering);
  if (library) {
    xaendar = addLibraryToConfig(xaendar, library);
    tsconfig = addLibraryPaths(tsconfig, library);
  }

  const entries: Entry[] = [
    {
      type: 'file',
      name: 'package.json',
      content: packageJson(name, version, style, rendering),
    },
    {
      type: 'file',
      name: 'xaendar.json',
      content: xaendar,
    },
    {
      type: 'file',
      name: 'vite.config.ts',
      content: viteConfigTs(rendering),
    },
    {
      type: 'file',
      name: 'tsconfig.json',
      content: tsconfig,
    },
    {
      type: 'file',
      name: '.gitignore',
      content: gitignore(),
    }
  ];
  
  const sources: Entry[] = [
    {
      type: 'file',
      name: 'index.html',
      content: indexHtml(componentName, style, rendering),
    },
    {
      type: 'file',
      name: 'main.ts',
      content: mainTs(),
    },
    {
      type: 'file',
      name: 'bootstrap.ts',
      content: runtime ? runtimeBootstrapTs(componentName, routed, server) : (rendering.bootstrap ?? bootstrapTs)(componentName),
    },
    {
      type: 'generateComponent',
      name: componentName,
    },
    {
      type: 'file',
      name: `styles.${style}`,
      content: styles(style)
    }
  ];

  const rootFiles = rendering.rootFiles?.(componentName);
  if (rootFiles?.length) {
    for (let i = 0; i < rootFiles.length; i++) {
      // The server of a project with i18n serves every language: from a build each, or from the one holding them all
      entries.push(i18n && rootFiles[i].name === 'server.ts' ? { type: 'file', name: 'server.ts', content: (runtime ? runtimeServerTs : i18nServerTs)(componentName) } : rootFiles[i]);
    }
  }

  if (i18n) {
    // Both catalogs start empty: `xd extract-i18n` fills the one of the source language, the translators the other
    entries.push({
      type: 'directory',
      name: 'locale',
      children: [NEW_SOURCE_LOCALE, NEW_TRANSLATION.locale].map(locale => ({ type: 'file', name: `messages.${locale}.json`, content: serializeCatalog(new Map()) }))
    });
  }

  const sourceFiles = rendering.sourceFiles?.(componentName);
  if (sourceFiles?.length) {
    for (let i = 0; i < sourceFiles.length; i++) {
      sources.push(runtime && sourceFiles[i].name === 'entry-server.ts' ? { type: 'file', name: 'entry-server.ts', content: runtimeEntryServerTs(componentName, routed) } : sourceFiles[i]);
    }
  }

  if (i18n) {
    // Written after the root component is generated, in place of its template: the one of a project with a router holds its outlet
    sources.push({ type: 'file', name: `${componentName}/${componentName}.xd.component.html`, content: (runtime ? runtimeRootHtml : i18nRootHtml)(componentName, routed) });
    if (runtime) {
      sources.push({ type: 'file', name: `${componentName}/${componentName}.xd.component.ts`, content: runtimeRootTs(componentName, style, routed, server) });
    }
  } else if (rendering.rootTemplate) {
    // Written after the root component is generated, in place of its template
    sources.push({ type: 'file', name: `${componentName}/${componentName}.xd.component.html`, content: rendering.rootTemplate(componentName) });
  }

  entries.push({ type: 'directory', name: 'src', children: sources });
  if (library) {
    // Written after the root component is generated, its template renders the example component of the library
    sources.push({ type: 'file', name: `${componentName}/${componentName}.xd.component.html`, content: workspaceRootHtml(componentName, library) });
    entries.push({
      type: 'directory',
      name: LIBRARIES_FOLDER,
      children: [{ type: 'directory', name: library.folder, children: buildLibraryStructure(library, version) }]
    });
  }

  return entries;
}
