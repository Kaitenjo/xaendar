import { dirname } from 'node:path';
import type { CompilerOptions, ParsedCommandLine } from 'typescript';
import { findConfigFile, ModuleKind, ModuleResolutionKind, parseJsonConfigFileContent, readConfigFile, resolveProjectReferencePath, sys } from 'typescript';
import type { TsConfig } from '../../types/ts-config.type';
import { getDiskReads } from '../disk-reads/disk-reads.utils';
import { normalizeFileName, resolvePosixPath } from '../path/path.utils';

/**
 * Suffix of the files declaring the components.
 */
export const COMPONENT_FILE_SUFFIX = '.xd.component.ts';

/**
 * Loads the `tsconfig.json` applicable to the given directory, using
 * TypeScript's standard config file resolution (`findConfigFile` walks up
 * parent directories). Falls back to empty options and no files if no config
 * file is found, rather than throwing — type checking simply runs with
 * default settings in that case.
 *
 * A `tsconfig.json` listing no file but other projects in its `references`, as the templates of Vite write it, holds
 * the options of none: the project it refers to that includes the components is read instead (see {@link findProject}).
 *
 * @param fromDir - Directory to start searching for `tsconfig.json` from,
 *   typically the project root or the directory of the component file being
 *   transformed. Must be a file-system path, not a `file://` URL.
 * @returns The resolved `compilerOptions`, resolving the modules as a bundler does (see
 *   {@link toBundlerOptions}), the project files matched by the config's
 *   `files`/`include`/`exclude` and the path of the config. The files must be part of the
 *   LanguageService program so that ambient declarations (e.g. a
 *   `globals.d.ts` declaring the global `Signal` namespace) are visible to
 *   the type-check shims.
 */
export function loadTsConfig(fromDir: string): TsConfig {
  const configPath = findConfigFile(fromDir, sys.fileExists, 'tsconfig.json');
  if (!configPath) {
    return { options: {}, fileNames: [], configPath: undefined };
  }

  const root = readProject(configPath);
  const { options, fileNames, configPath: path } = findProject(collectProjects(root), fromDir) ?? root;
  return { options, fileNames, configPath: path };
}

/**
 * Reads the project of a directory for a request of the editor, as {@link loadTsConfig} does, once for all the steps of
 * the request (see {@link getDiskReads}): finding the files of a project walks every folder it includes.
 *
 * @param fromDir - The directory of the file the request is about.
 * @returns The project, the same object to every step of the request.
 */
export function readProjectConfig(fromDir: string): TsConfig {
  const { configs } = getDiskReads();
  let config = configs.get(fromDir);
  if (!config) {
    config = loadTsConfig(fromDir);
    configs.set(fromDir, config);
  }

  return config;
}

/**
 * Reads a configuration file of TypeScript, with the ones it extends.
 *
 * @param configPath - The path of the file.
 * @returns What the file says, with its path.
 */
function readProject(configPath: string): ParsedCommandLine & { readonly configPath: string } {
  const { config } = readConfigFile(configPath, sys.readFile);
  const project = parseJsonConfigFileContent(config, sys, dirname(configPath));
  return Object.assign(project, { options: toBundlerOptions(project.options), configPath });
}

/**
 * Makes the options of a project that resolves the modules as Node does (`"module": "nodenext"`, what `tsc --init` writes)
 * resolve them as Vite does, which builds every project: Node wants the extension in the path of an import, which neither
 * the `@import` of the templates nor the code generated for them write, and takes a project whose `package.json` declares
 * no `"type": "module"` as CommonJS.
 *
 * @param options - The options of the project.
 * @returns The options, the given ones when they already do.
 */
function toBundlerOptions(options: CompilerOptions): CompilerOptions {
  const { module, moduleResolution } = options;
  const resolvesAsNode = moduleResolution === undefined
    ? module !== undefined && module >= ModuleKind.Node16 && module <= ModuleKind.NodeNext
    : moduleResolution === ModuleResolutionKind.Node16 || moduleResolution === ModuleResolutionKind.NodeNext;
  return resolvesAsNode ? { ...options, module: ModuleKind.ESNext, moduleResolution: ModuleResolutionKind.Bundler } : options;
}

/**
 * Collects the projects with files a configuration stands for: itself, or, when it lists none, the ones it refers to,
 * and the ones these refer to in turn when they list none either.
 *
 * @param project - The project.
 * @param visited - The paths of the configurations read, each read once.
 * @returns The projects, in the order of the references.
 */
function collectProjects(project: ReturnType<typeof readProject>, visited = new Set([project.configPath])): ReturnType<typeof readProject>[] {
  if (project.fileNames.length) {
    return [project];
  }

  const projects = new Array<ReturnType<typeof readProject>>();
  for (const reference of project.projectReferences ?? []) {
    const path = resolveProjectReferencePath(reference);
    if (!visited.has(path) && sys.fileExists(path)) {
      visited.add(path);
      projects.push(...collectProjects(readProject(path), visited));
    }
  }

  return projects;
}

/**
 * Finds, among several projects, the one of the components of a directory: the first including one of them, else the first
 * including any component, else the first one.
 *
 * @param projects - The projects.
 * @param dir - The directory.
 * @returns The project, `undefined` when there is none.
 */
function findProject(projects: readonly ReturnType<typeof readProject>[], dir: string): ReturnType<typeof readProject> | undefined {
  if (projects.length < 2) {
    return projects[0];
  }

  const prefix = `${normalizeFileName(resolvePosixPath(dir))}/`;
  let fallback: ReturnType<typeof readProject> | undefined;
  for (const project of projects) {
    const components = project.fileNames.filter(fileName => fileName.endsWith(COMPONENT_FILE_SUFFIX));
    if (components.some(fileName => normalizeFileName(fileName).startsWith(prefix))) {
      return project;
    }

    if (components.length) {
      fallback ??= project;
    }
  }

  return fallback ?? projects[0];
}
