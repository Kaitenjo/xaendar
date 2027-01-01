import { loadCompilerExtensions } from '@xaendar/compiler';
import { disposeLanguageService } from '@xaendar/language-core';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { build, type InlineConfig } from 'vite';
import { XaendarPluginError } from '../../models/plugin-error/plugin-error.model';
import { clearClientModules } from '../../registry/client-module-registry/client-module-registry';
import { clearMetadataRegistry } from '../../registry/metadata-registry/metadata-registry';
import type { BuildLibraryOptions } from '../../types/build-library-options.type';
import type { LibraryBuild } from '../../types/library-build.type';
import type { LibraryPackageJson } from '../../types/library-package-json.type';
import type { XaendarPluginOptions } from '../../types/xaendar-plugin-options.type';
import { resolvePosixPath, toRealPath } from '../../utils/path/path.utils';
import { resolveWorkspaceLibraries } from '../../utils/workspace-libraries/workspace-libraries.utils';
import { analyzeLibrary, createLibraryProgram } from '../library-analysis/library-analysis.utils';
import { createExternalMatcher, createLibraryBuildConfig } from '../library-build-config/library-build-config.utils';
import { createCustomElementsManifest, CUSTOM_ELEMENTS_MANIFEST } from '../library-custom-elements/library-custom-elements.utils';
import { checkLibraryDeclarations, emitLibraryDeclarations } from '../library-declarations/library-declarations.utils';
import { collectLibraryElements, hasLibraryComponents, writeElementsModule, writeLibraryElementTypes } from '../library-element-types/library-element-types.utils';
import { collectFormFields, collectInputTypes } from '../library-form-fields/library-form-fields.utils';
import { createLibraryManifest, createLibraryPackageJson, findUndeclaredTypePackages } from '../library-package/library-package.utils';
import { resolveWorkspaceRanges } from '../library-ranges/library-ranges.utils';
import { copyLibraryTexts } from '../library-texts/library-texts.utils';
import { addTokensToElements, addTokensToPackageJson, LIBRARY_TOKENS, readLibraryTokens } from '../library-tokens/library-tokens.utils';
import { addWrappersToPackageJson, collectElementWrappers, writeLibraryWrappers } from '../library-wrappers/library-wrappers.utils';

/**
 * The builds of libraries started, each one starting once the one before is over, whether it failed or not.
 */
let queue: Promise<unknown> = Promise.resolve();

/**
 * Builds a library of components and directives into a package ready to be published (`npm publish ./dist/ui`), already
 * compiled: the applications installing it import its components and directives in their templates, by the name of
 * the package, without compiling them.
 *
 * The package holds:
 * - the JavaScript of the browser: an ES module for the entry, one for each module declaring a component or a directive
 *   and one for each other module the entry exports from (a function, a constant), so that importing it brings no
 *   component, named after their path relative to the folder of the entry (`card/card.xd.component.js`), the templates
 *   compiled into them, the packages the library depends on, the Xaendar ones included, left to the application;
 * - with `ssr`, the same modules compiled for the server, in `server`;
 * - the declarations of the modules (`.d.ts`), and the ones typing its elements in the DOM, in JSX and in Vue (see
 *   `writeLibraryElementTypes`);
 * - `xaendar-elements.js`, exported as `./elements`, the module importing the ones of all its components, for the
 *   applications writing their tags outside Xaendar (see `writeElementsModule`);
 * - `xaendar-manifest.json`, describing the components and the directives it exports (see `LibraryManifest`);
 * - with `tokens`, `tokens.css`, the design tokens of the library, which an application lists among its own;
 * - its `package.json` (see `createLibraryPackageJson`), its `workspace:` ranges written as versions (see
 *   `resolveWorkspaceRanges`; the ones left are a warning), and the README, the license, the notices and the changelog of
 *   the library (see `copyLibraryTexts`).
 *
 * Each library is compiled on its own: the components and the directives an earlier build registered, as another
 * library of the workspace compiled from its sources, are forgotten first, and so are the files of the application built
 * before it, which the code of the library for the server would name, and the program type-checking its
 * templates, whose options were the ones of that library. The compiler keeps them for the whole process, so builds
 * started together run one after the other, in the order of the calls; a dev server of the same process is not
 * supported beside them.
 *
 * @param options - The library, its options, the folder of the package and the plugins transpiling the decorators.
 * @returns A promise resolving once the package is written.
 * @throws A {@link XaendarPluginError}, which a command shows alone, for what the author of the library can fix. If the
 *   library cannot be read or compiled, or uses the components of a package it does not declare, or its
 *   declarations cannot be emitted, checked before anything is written, its folder of the package is not one the build may
 *   empty (see {@link assertSafeOutDir} and {@link assertPackageFolder}), or its `package.json` names another package (see
 *   {@link assertPackageName}).
 */
export function buildLibrary(options: BuildLibraryOptions): Promise<void> {
  const result = queue.then(() => compileLibrary(options));
  queue = result.catch(() => undefined);
  return result;
}

/**
 * Builds a library into its package, alone in the process (see {@link buildLibrary}).
 *
 * @param options - The library, its options, the folder of the package and the plugins transpiling the decorators.
 * @returns A promise resolving once the package is written.
 */
async function compileLibrary(options: BuildLibraryOptions): Promise<void> {
  clearMetadataRegistry();
  clearClientModules();
  disposeLanguageService();
  const library: LibraryBuild = Object.assign({ dependencies: options.dependencies, compilerExtensions: options.compilerExtensions }, resolveWorkspaceLibraries([options], process.cwd())![0]);
  const outDir = toRealPath(resolvePosixPath(process.cwd(), options.outDir));
  assertSafeOutDir(outDir, library.root, toRealPath(resolvePosixPath(process.cwd(), '.')));
  const packageJson: LibraryPackageJson = JSON.parse(await readFile(`${library.root}/package.json`, 'utf-8'));
  assertPackageName(packageJson, library);
  await assertPackageFolder(outDir, library);
  const program = createLibraryProgram(library, outDir);
  const analysis = await analyzeLibrary(library, program);
  // The same ones the Xaendar plugin loads for the build (they are loaded once per project), so a failure comes before any work
  const { registry } = await loadCompilerExtensions(library.root, { compilerExtensions: options.compilerExtensions, configDir: process.cwd() });
  const manifest = createLibraryManifest(packageJson, analysis, program, library, options.xaendarVersion, registry);
  const customElements = createCustomElementsManifest(analysis, program, registry);
  const tokens = await readLibraryTokens(library);
  if (tokens && customElements) {
    addTokensToElements(customElements, analysis, tokens.tokens);
  }

  // Before the builds, which empty the folder of the package: a failure leaves the package built before as it is
  checkLibraryDeclarations(program);
  const xaendarPackages = new Set<string>();
  const external = createExternalMatcher(packageJson, xaendarPackages);
  const moduleChecks: XaendarPluginOptions['moduleChecks'] = new Map();

  await buildModules(createLibraryBuildConfig(library, options.plugins, analysis, outDir, external, false, moduleChecks));
  // First of all: the next build of the library may empty this folder, even when this one stops halfway (see assertPackageFolder)
  await writeFile(`${outDir}/package.json`, `${JSON.stringify({ name: library.name })}\n`, 'utf-8');
  if (library.ssr) {
    await buildModules(createLibraryBuildConfig(library, options.plugins, analysis, outDir, external, true, moduleChecks));
  }

  const undeclared = findUndeclaredTypePackages(emitLibraryDeclarations(program, analysis, xaendarPackages), packageJson);
  if (undeclared.length) {
    console.warn(`⚠  The types of ${library.name} import ${undeclared.join(', ')}, which its package.json does not declare: TypeScript may not find it in an application installing the library. Add it to the dependencies or to the peerDependencies of ${library.name}`);
  }

  const elements = collectLibraryElements(analysis);
  const formFields = collectFormFields(analysis, elements ?? [], program);
  if (elements?.length) {
    // For the libraries with a component extending one: its declarations do not tell its host directives
    elements.filter(({ selector }) => formFields.has(selector)).forEach(({ module, className }) => {
      manifest.declarations[`${module}#${className}`].formAssociated = true;
    });
    await writeLibraryElementTypes(outDir, analysis, elements, formFields, manifest.declarations);
  }

  if (hasLibraryComponents(analysis)) {
    await writeElementsModule(outDir, analysis, library.ssr);
  }

  if (customElements) {
    await writeFile(`${outDir}/${CUSTOM_ELEMENTS_MANIFEST}`, `${JSON.stringify(customElements, null, 2)}\n`, 'utf-8');
  }

  if (tokens) {
    await writeFile(`${outDir}/${LIBRARY_TOKENS}`, tokens.css, 'utf-8');
  }

  await writeFile(`${outDir}/xaendar-manifest.json`, `${JSON.stringify(tokens ? { ...manifest, tokens: tokens.tokens } : manifest, null, 2)}\n`, 'utf-8');
  const wrappers = library.wrappers?.length && elements && customElements
    ? collectElementWrappers(analysis, elements, customElements, formFields, collectInputTypes(analysis, elements, program))
    : undefined;
  if (wrappers) {
    await writeLibraryWrappers(outDir, wrappers, library.wrappers!);
    // The wrappers load the signals
    xaendarPackages.add('@xaendar/signals');
  }

  const result = createLibraryPackageJson(packageJson, analysis, library.ssr, options.xaendarVersion, xaendarPackages);
  wrappers && addWrappersToPackageJson(result, wrappers, library.wrappers!);
  tokens && addTokensToPackageJson(result);
  const left = resolveWorkspaceRanges(result, library);
  if (left.length) {
    console.warn(`⚠  The package of ${library.name} depends on ${left.join(', ')}, which npm publish leaves as written: nobody could install the package. Write a version in the package.json of the library, or publish a catalog: one with pnpm from the root of the workspace`);
  }

  await writeFile(`${outDir}/package.json`, `${JSON.stringify(result, null, 2)}\n`, 'utf-8');
  await copyLibraryTexts(library.root, process.cwd(), outDir);
}

/**
 * Builds the modules of a library with Vite.
 *
 * @param config - The configuration of the build.
 * @returns A promise resolving once the modules are written.
 * @throws The {@link XaendarPluginError} a plugin of the build failed with, which Vite puts, with its stack, in the message
 *   of an error of its own, or the error of Vite for any other failure.
 */
async function buildModules(config: InlineConfig): Promise<void> {
  try {
    await build(config);
  } catch (error) {
    throw (error as { readonly errors?: readonly unknown[] }).errors?.find(cause => cause instanceof XaendarPluginError) ?? error;
  }
}

/**
 * Checks the folder of the package of a library, which the build empties first: it holds neither the library nor the
 * folder the build runs from (the workspace), and is inside the latter.
 *
 * N.B. Deliberate: Vite empties an `outDir` the build forces it to (`emptyOutDir: true`) without the check it makes on
 * its own, and an `outDir` of `.` deleted the whole workspace but `.git`. Keep the check before the first build, on
 * real paths (`toRealPath`): the folder of the library is one, and an `outDir` written through a link to it would pass.
 *
 * @param outDir - The folder of the package, its real path.
 * @param root - The folder of the library, its real path.
 * @param cwd - The folder the build runs from, its real path.
 * @throws If the folder holds the library or the workspace, or is outside the workspace.
 */
function assertSafeOutDir(outDir: string, root: string, cwd: string): void {
  if (isWithin(root, outDir) || isWithin(cwd, outDir) || !isWithin(outDir, cwd)) {
    throw new XaendarPluginError(`The outDir ${outDir} of the library ${root} ${isWithin(outDir, cwd) ? 'holds its sources or the workspace' : 'is outside the workspace'}: the build empties it first. Choose a folder of its own inside the workspace, such as dist/<library>`);
  }
}

/**
 * Checks that the folder of the package of a library, which the build empties first, holds nothing but an earlier build of
 * that library: it is missing, empty, or the `package.json` in it names the library. Any other folder may hold sources, the
 * application, or the package of another library.
 *
 * @param outDir - The folder of the package, its real path.
 * @param library - The library.
 * @returns A promise resolving once the folder is read.
 * @throws If the folder holds anything else.
 */
async function assertPackageFolder(outDir: string, { name, root }: LibraryBuild): Promise<void> {
  const files = await readdir(outDir).catch(toMissing);
  // Vite keeps the .git of the folder it empties: a package published from a repository of its own
  if (!files?.some(file => file !== '.git')) {
    return;
  }

  const text = await readFile(`${outDir}/package.json`, 'utf-8').catch(toMissing);
  const found = text && (JSON.parse(text) as { name?: string }).name;
  if (found !== name) {
    throw new XaendarPluginError(`The outDir ${outDir} of the library ${root} holds ${found ? `the package ${found}` : 'files no build of the library wrote'}: the build empties it first. Choose a folder of its own, such as dist/<library>, or delete this one if nothing in it is needed`);
  }
}

/**
 * Turns the failure of a read into `undefined` when the file or the folder is missing, throwing any other one.
 *
 * @param error - The failure.
 * @returns `undefined`.
 * @throws The failure, when it is another one.
 */
function toMissing(error: NodeJS.ErrnoException): undefined {
  if (error.code !== 'ENOENT') {
    throw error;
  }
}

/**
 * Checks that the `package.json` of a library names the package it is built as: its manifest records the name of the
 * library, which the applications compare with the one of the package they install.
 *
 * @param packageJson - The `package.json` of the library.
 * @param library - The library, named by its options (the key of `libs` in `xaendar.json`).
 * @throws If the `package.json` names another package, or none.
 */
function assertPackageName(packageJson: LibraryPackageJson, library: LibraryBuild): void {
  if (packageJson.name !== library.name) {
    throw new XaendarPluginError(`The library ${library.root} is named ${library.name}, but its package.json ${packageJson.name === undefined ? 'names no package' : `names the package ${packageJson.name}`}: the applications install it by the name of its package.json, which its manifest records. Give the library in libs of xaendar.json and its package.json the same name`);
  }
}

/**
 * Tells whether a path is a folder or inside it.
 *
 * @param path - The path, absolute.
 * @param folder - The folder, absolute.
 * @returns `true` when it is.
 */
function isWithin(path: string, folder: string): boolean {
  return path === folder || path.startsWith(folder.endsWith('/') ? folder : `${folder}/`);
}
