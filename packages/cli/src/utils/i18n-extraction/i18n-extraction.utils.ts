import { extractComponentsMetadataFromSourceFile, loadCompilerExtensions, parseTemplate } from '@xaendar/compiler';
import { loadTsConfig, resolvePosixPath, toPosixPath } from '@xaendar/language-core';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import * as typescript from 'typescript';
import type { I18nMessage } from '@xaendar/i18n/compiler';
import type { I18nProblem } from '../../types/i18n-problem.type';
import type { I18nTools } from '../../types/i18n-tools.type';
import type { LocatedMessage } from '../../types/located-message.type';
import type { ProjectMessages } from '../../types/project-messages.type';
import type { XaendarConfig } from '../../types/xaendar-config.type';
import { describeFileError } from '../i18n-problem/i18n-problem.utils';
import { I18nCommandError } from '../i18n-tools/i18n-tools.utils';
import { getLine } from '../source-position/source-position.utils';

/**
 * A module of the code the messages of which are extracted: TypeScript or JavaScript, never a declaration file.
 */
const MODULE_RE = /\.[cm]?[jt]sx?$/;

/**
 * A declaration file, which holds no code.
 */
const DECLARATION_RE = /\.d\.[cm]?ts$/;

/**
 * The folders the messages are never extracted from: the installed packages and the builds.
 */
const IGNORED_FOLDERS = new Set(['node_modules', 'dist']);

/**
 * The messages of some files, with the problems the ones of the files after them are added to.
 */
type SourceMessages = Pick<ProjectMessages, 'messages' | 'templates' | 'modules'> & { readonly problems: I18nProblem[] };

/**
 * Finds the files of a project that may write messages: the ones its `tsconfig.json` includes (its `include`, `exclude` and
 * `files`, so that the specs it leaves out are left out), TypeScript and JavaScript but the declarations, never in
 * `node_modules`, `dist` or a hidden folder. The ones outside the folder of the project, as the sources several
 * applications of a repository share, are among them: the build asks for their translations too.
 *
 * @param dir - The folder of the project.
 * @returns The absolute paths, with forward slashes, sorted.
 * @throws An {@link I18nCommandError} when the `tsconfig.json` cannot be read: the catalog written from the files found would
 *   lose the messages of the others.
 */
export function findSourceFiles(dir: string): string[] {
  const root = toPosixPath(dir);
  const { fileNames, error } = loadTsConfig(dir);
  if (error) {
    throw new I18nCommandError(error);
  }

  return fileNames
    .map(toPosixPath)
    .filter(file => {
      const folders = relative(root, dirname(file)).split(/[\\/]/);
      return MODULE_RE.test(file) && !DECLARATION_RE.test(file) && !folders.some(folder => IGNORED_FOLDERS.has(folder) || (folder.startsWith('.') && folder !== '..'));
    })
    .sort();
}

/**
 * Extracts every message of a project: the ones its components' templates mark (`i18n`, `i18n.<attribute>`, `@plural`,
 * `@select`, as the extensions of the project give them) and the ones its modules write with `msg`. A template is the
 * `templateUrl` of a component declared in one of the files of the project (see {@link findSourceFiles}), read once however
 * many components share it; a file that cannot be read, a template that does not parse and an id shared by different messages
 * are problems, never an exception.
 *
 * The libraries of its workspace are read for the ids of their messages alone: the build of the project translates them from
 * its catalogs, whose translations of them are in use.
 *
 * @param dir - The folder of the project.
 * @param config - The `compilerExtensions` of its `xaendar.json`, which the templates are parsed with, those of its
 *   dependencies too, and its `libs`.
 * @param tools - The tools of the messages of the project (see `loadI18nTools`).
 * @returns The messages with where they are written, the ids of the ones of the libraries, and the problems.
 * @throws An {@link I18nCommandError} when the compiler extensions of the project, its `tsconfig.json` or the one of a
 *   library cannot be read.
 */
export async function extractProjectMessages(dir: string, { compilerExtensions, libs = {} }: Pick<XaendarConfig, 'compilerExtensions' | 'libs'>, tools: I18nTools): Promise<ProjectMessages> {
  let registry: Awaited<ReturnType<typeof loadCompilerExtensions>>['registry'];
  try {
    ({ registry } = await loadCompilerExtensions(dir, { compilerExtensions, configDir: dir }));
  } catch (error) {
    throw new I18nCommandError((error as Error).message, { cause: error });
  }

  const files = findSourceFiles(dir);
  const { messages, problems, templates, modules } = await readSources(files, dir, dir, registry, tools);
  problems.push(...findConflicts(messages, tools));

  const read = new Set(files);
  const libraryIds = new Set<string>();
  for (const { root } of Object.values(libs)) {
    const folder = resolve(dir, root);
    const library = await readSources(findSourceFiles(folder).filter(file => !read.has(file)), folder, dir, registry, tools);
    problems.push(...library.problems);
    for (const { message } of library.messages) {
      libraryIds.add(message.id);
    }
  }

  return { messages, problems, templates, modules, libraryIds };
}

/**
 * Extracts the messages of some files, and of the templates of the components they declare.
 *
 * @param files - The absolute paths of the files.
 * @param root - The folder whose `tsconfig.json` includes them: the project, or a library of its workspace.
 * @param dir - The folder of the project, which the files are named from.
 * @param registry - The compiler extensions of the project.
 * @param tools - The tools of the messages.
 * @returns The messages, what could not be read, and how many templates and modules were.
 */
async function readSources(files: readonly string[], root: string, dir: string, registry: Parameters<typeof parseTemplate>[1], tools: I18nTools): Promise<SourceMessages> {
  const { options } = loadTsConfig(root);
  const messages = new Array<LocatedMessage>();
  const problems = new Array<I18nProblem>();
  const templates = new Set<string>();
  let modules = 0;
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const name = relative(dir, file).replaceAll('\\', '/');
    const text = readFileSync(file, 'utf-8');
    if (text.includes('@xaendar/i18n')) {
      try {
        const found = tools.extractCodeMessages(text, file, typescript);
        modules += found.length ? 1 : 0;
        messages.push(...locate(found, name, text));
      } catch (error) {
        problems.push(describeFileError(error, name, text));
      }
    }

    if (text.includes('@WebComponent')) {
      for (const templatePath of await findTemplates(file, name, text, options, problems)) {
        if (!templates.has(templatePath)) {
          templates.add(templatePath);
          readTemplate(templatePath, dir, registry, tools, messages, problems);
        }
      }
    }
  }

  return { messages, problems, templates: templates.size, modules };
}

/**
 * Attaches to messages the file and the line they are written at.
 *
 * @param found - The messages, whose spans are offsets in the text.
 * @param file - The file, relative to the project.
 * @param text - Its text.
 * @returns The located messages.
 */
function locate(found: readonly I18nMessage[], file: string, text: string): LocatedMessage[] {
  return found.map(message => ({ message, file, line: getLine(text, message.span.start) }));
}

/**
 * Finds the templates of the components a file declares.
 *
 * @param file - The absolute path of the file.
 * @param name - The file, relative to the project.
 * @param text - Its text.
 * @param options - The compiler options of the project.
 * @param problems - Where a component that cannot be read, and a template missing, are added.
 * @returns The absolute paths of the files of the templates.
 */
async function findTemplates(file: string, name: string, text: string, options: Parameters<typeof extractComponentsMetadataFromSourceFile>[1], problems: I18nProblem[]): Promise<string[]> {
  let components: Awaited<ReturnType<typeof extractComponentsMetadataFromSourceFile>>;
  try {
    components = await extractComponentsMetadataFromSourceFile(typescript.createSourceFile(file, text, typescript.ScriptTarget.Latest, true), options);
  } catch (error) {
    problems.push({ file: name, severity: 'error', message: `Cannot read the components of the file: ${(error as Error).message}` });
    return [];
  }

  const paths = new Array<string>();
  for (const { className, templateUrl } of components?.values() ?? []) {
    if (!templateUrl) {
      continue;
    }

    const path = resolvePosixPath(dirname(file), templateUrl);
    if (existsSync(path)) {
      paths.push(path);
    } else {
      problems.push({ file: name, severity: 'error', message: `The template ${templateUrl} of ${className} does not exist: its messages cannot be extracted` });
    }
  }

  return paths;
}

/**
 * Parses a template and adds its messages.
 *
 * @param path - The absolute path of its file.
 * @param dir - The folder of the project.
 * @param registry - The compiler extensions of the project.
 * @param tools - The tools of the messages.
 * @param messages - Where its messages are added.
 * @param problems - Where the error of a template that does not parse is added.
 */
function readTemplate(path: string, dir: string, registry: Parameters<typeof parseTemplate>[1], tools: I18nTools, messages: LocatedMessage[], problems: I18nProblem[]): void {
  const name = relative(dir, path).replaceAll('\\', '/');
  const text = readFileSync(path, 'utf-8');
  try {
    messages.push(...locate(tools.extractMessages(parseTemplate(text, registry), registry), name, text));
  } catch (error) {
    problems.push(describeFileError(error, name, text));
  }
}

/**
 * Finds the ids that different messages share: the same id with the same text and meaning in several places is one message.
 *
 * @param messages - The messages of the project.
 * @param tools - The tools of the messages.
 * @returns A problem for each id, at its first message, listing the messages that differ with where they are.
 */
function findConflicts(messages: readonly LocatedMessage[], tools: I18nTools): I18nProblem[] {
  return tools.findConflictingMessages(messages.map(({ message }) => message)).map(id => {
    const sites = messages.filter(({ message }) => message.id === id);
    const variants = new Map<string, LocatedMessage[]>();
    for (const site of sites) {
      const key = `${site.message.meaning ?? ''}\u241F${site.message.text}`;
      variants.set(key, [...variants.get(key) ?? [], site]);
    }

    const described = [...variants.values()].map(([first, ...others]) => `"${first.message.text}"${first.message.meaning ? ` (meaning "${first.message.meaning}")` : ''} at ${[first, ...others].map(({ file, line }) => `${file}:${line}`).join(', ')}`);
    return { file: sites[0].file, line: sites[0].line, severity: 'error', message: `The id "${id}" is used by different messages: ${described.join(' and ')}. Give each its own id (i18n="@@other.id", msg({ id: 'other.id' })) or write the same text` } as const;
  });
}
