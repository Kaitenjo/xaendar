import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire, findPackageJSON } from 'node:module';
import { dirname, resolve } from 'node:path';
import { build as tsupBuild } from 'tsup';
import { XaendarPackageJson } from '../types/xaendar-package-json.type.js';
import { createExtensionChangelog } from './extension-changelog.js';
import { collectBundledPackages, NOTICES_FILE, writeNotices } from './third-party-notices.js';

/**
 * Options for building an extension package and its embedded language server.
 */
export type BuildExtensionProjectOptions = {
  /**
   * Package folder name (for example, `vscode-client`).
   */
  projectName: string;

  /**
   * Absolute or workspace-relative path to the extension package root.
   */
  projectPath: string;

  /**
   * Parsed package configuration.
   */
  pkg: XaendarPackageJson;

  /**
   * Path to the root TypeScript configuration used by tsup.
   */
  tsconfigPath: string;

  /**
   * Enables watch mode for extension and language-server builds.
   * Defaults to `false`.
   */
  watch?: boolean;

  /**
   * Watch patterns for the extension client build.
   */
  extensionWatchPatterns?: string[];

  /**
   * Watch patterns for the language-server build.
   */
  serverWatchPatterns?: string[];
};

/**
 * Builds a VS Code extension package and its bundled language server, with the licenses of the packages the two bundles
 * hold and of the files it copies from others, which its own `THIRD-PARTY-NOTICES.txt` tells (see {@link writeNotices}). Both are minified, but in watch mode: each window loads them, and keeps them in memory.
 *
 * @param options Build options for extension and server targets.
 */
export async function buildExtensionProject(options: BuildExtensionProjectOptions): Promise<void> {
  const {
    projectName,
    projectPath,
    pkg,
    tsconfigPath,
    watch = false,
    extensionWatchPatterns,
    serverWatchPatterns,
  } = options;

  assertVscodeEngine(pkg);

  const entry = pkg.xaendar?.entry ?? 'src/public-api.ts';
  const outDir = resolve(projectPath, '../../dist/@xaendar', projectName);
  const distDir = resolve(outDir, 'dist');
  const entryPath = resolve(projectPath, entry).replace(/\\/g, '/');
  const bundledPackages = new Set<string>();

  await tsupBuild({
    entry: {
      [projectName]: entryPath
    },
    outDir: distDir,
    format: ['cjs'],
    platform: 'node',
    target: 'node18',
    bundle: true,
    external: ['vscode'],
    dts: false,
    sourcemap: true,
    // The source maps stay in dist, to read the stack of an error
    minify: !watch,
    clean: true,
    esbuildPlugins: [collectBundledPackages(bundledPackages)],
    watch: watch ? extensionWatchPatterns : undefined,
    tsconfig: tsconfigPath,
  });

  writePackageJsonForExtensionProject(projectName, projectPath, pkg, outDir);

  await buildLanguageServerInto(resolve(projectPath, '../language-server'), resolve(outDir, 'server'), {
    tsconfigPath,
    watch,
    watchPatterns: serverWatchPatterns,
    bundledPackages,
  });

  const ownNotices = resolve(projectPath, NOTICES_FILE);
  writeNotices(bundledPackages, outDir, existsSync(ownNotices) ? [readFileSync(ownNotices, 'utf-8')] : []);
}

/**
 * Reads the lowest version of VS Code a range of `engines.vscode` accepts (`^1.91.0` gives `[1, 91, 0]`).
 *
 * @param range - The range.
 * @returns The parts of the version, or `undefined` for a range not starting with one.
 */
function readLowestVersion(range: string | undefined): number[] | undefined {
  const match = range && /^[\^~>=\s]*(\d+)\.(\d+)\.(\d+)/.exec(range);
  return match ? match.slice(1).map(Number) : undefined;
}

/**
 * Checks that the extension asks for at least the version of VS Code its `vscode-languageclient` requires: the client
 * throws at activation on an older one, which the Marketplace would still install the extension on, so a later update
 * of the client must raise `engines.vscode` too.
 *
 * @param pkg - The `package.json` of the extension.
 * @throws If `engines.vscode` accepts an older version than the client, or either range cannot be read.
 */
function assertVscodeEngine(pkg: XaendarPackageJson): void {
  const clientPackageJson = JSON.parse(readFileSync(findPackageJSON('vscode-languageclient', import.meta.url)!, 'utf-8')) as XaendarPackageJson;
  const declared = pkg.engines?.['vscode'];
  const required = clientPackageJson.engines?.['vscode'];
  const declaredVersion = readLowestVersion(declared);
  const requiredVersion = readLowestVersion(required);
  if (!declaredVersion || !requiredVersion) {
    throw new Error(`The engines.vscode ${declared} of ${pkg.name} or the ${required} of vscode-languageclient is not a range starting with a version`);
  }

  const difference = declaredVersion.map((part, i) => part - requiredVersion[i]).find(part => part !== 0) ?? 0;
  if (difference < 0) {
    throw new Error(`The engines.vscode ${declared} of ${pkg.name} is below the ${required} vscode-languageclient requires: raise it`);
  }
}

/**
 * Builds the language server bundle into the provided output directory.
 *
 * @param serverProjectPath Language-server package root.
 * @param serverOutDir Destination directory for the compiled server.
 * @param options Build options for server target.
 */
async function buildLanguageServerInto(
  serverProjectPath: string,
  serverOutDir: string,
  options: {
    tsconfigPath: string;
    watch: boolean;
    watchPatterns?: string[];
    bundledPackages: Set<string>;
  }
): Promise<void> {
  const serverEntry = resolve(serverProjectPath, 'src/lib/server/server.ts');

  await tsupBuild({
    entry: { server: serverEntry },
    outDir: serverOutDir,
    format: ['cjs'],
    platform: 'node',
    target: 'node18',
    bundle: true,
    // The bundle is no module of the compiler: the extensions get the one of the project (see `findCompilerHost`)
    define: { 'import.meta.url': 'undefined' },
    external: ['vscode'],
    dts: false,
    sourcemap: true,
    minify: !options.watch,
    clean: true,
    esbuildPlugins: [collectBundledPackages(options.bundledPackages)],
    watch: options.watch ? options.watchPatterns : undefined,
    tsconfig: options.tsconfigPath,
    // TypeScript is bundled: it looks for its default libraries next to the bundle
    onSuccess: async () => copyTypeScriptLibraries(serverOutDir),
  });
}

/**
 * Copies the default libraries of TypeScript (`lib.*.d.ts`) into a folder: the bundled language server reads them
 * from its own folder, without them the templates are type-checked without the standard types (e.g. `ReturnType`).
 *
 * @param outDir Destination folder, the one of the bundled language server.
 */
function copyTypeScriptLibraries(outDir: string): void {
  const typescriptLibDir = dirname(createRequire(import.meta.url).resolve('typescript'));
  const libraries = readdirSync(typescriptLibDir).filter(fileName => /^lib\..*\.d\.ts$/.test(fileName));

  for (const library of libraries) {
    copyFileSync(resolve(typescriptLibDir, library), resolve(outDir, library));
  }
}

/**
 * Writes the extension `package.json`, copying the manifest fields of the source one (`displayName`, `keywords`,
 * `repository`, `homepage`, `bugs`, `engines`, `activationEvents`, `contributes` and `capabilities`), and copies into output the `syntaxes`
 * folder holding the grammars it contributes plus the `README.md`, `LICENSE`, `icon.png`, `language-configuration.json`
 * and `.vscodeignore` files, when present. The `CHANGELOG.md` beside them, which the Marketplace and the editor show, is
 * made from the one of the repository (see {@link createExtensionChangelog}).
 *
 * The Marketplace rejects scoped names, so the extension is published as `xaendar` whatever the source name is.
 *
 * @param projectName Extension package folder name.
 * @param projectPath Extension package root path.
 * @param pkg Parsed source package metadata.
 * @param outDir Destination package directory under `dist`.
 */
function writePackageJsonForExtensionProject(projectName: string, projectPath: string, pkg: XaendarPackageJson, outDir: string): void {
  const distPkg: Record<string, unknown> = {
    name: 'language-service',
    displayName: pkg['displayName'],
    version: pkg.version!,
    description: pkg.description ?? '',
    author: pkg.author ?? '',
    license: pkg.license ?? 'MIT',
    type: 'module',
    publisher: 'xaendar',
    repository: pkg.repository,
    homepage: pkg.homepage,
    bugs: pkg.bugs,
    keywords: pkg.keywords,
    engines: pkg.engines,
    categories: ['Programming Languages', 'Linters', 'Formatters'],
    activationEvents: pkg['activationEvents'],
    main: `./dist/${projectName}.cjs`,
    contributes: pkg['contributes'],
    capabilities: pkg['capabilities'],
  };

  if (existsSync(resolve(projectPath, 'icon.png'))) {
    distPkg['icon'] = 'icon.png';
  }

  mkdirSync(outDir, { recursive: true });
  const packageJsonPath = resolve(outDir, 'package.json');
  writeFileSync(packageJsonPath, JSON.stringify(distPkg, null, 2), 'utf-8');

  cpSync(resolve(projectPath, 'syntaxes'), resolve(outDir, 'syntaxes'), { recursive: true, filter: source => !source.endsWith('.spec.ts') });

  const assets = ['README.md', 'LICENSE', 'icon.png', 'language-configuration.json', '.vscodeignore'];
  for (let i = 0; i < assets.length; i++) {
    const assetPath = resolve(projectPath, assets[i]);
    if (existsSync(assetPath)) {
      copyFileSync(assetPath, resolve(outDir, assets[i]));
    }
  }

  writeFileSync(resolve(outDir, 'CHANGELOG.md'), createExtensionChangelog(readFileSync(resolve(projectPath, '../../CHANGELOG.md'), 'utf-8')), 'utf-8');
}
