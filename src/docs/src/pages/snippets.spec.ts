// @vitest-environment node
import { resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import type { SourceFile } from '../core/sources/source-files.utils';

/**
 * The modules of the snippets of the pages and of the API reference.
 */
const MODULES = import.meta.glob<Record<string, unknown>>('./**/*.snippets.ts', { eager: true });
/**
 * The folder of the site, with the separators TypeScript writes paths with.
 */
const SITE = resolve(import.meta.dirname, '../..').replaceAll('\\', '/');
/**
 * The folder the snippets are checked in, which exists only for TypeScript.
 */
const FOLDER = `${SITE}/snippets-to-check`;
/**
 * The errors of a snippet that shows a part of the code, or imports a file of the project it is about: a name or a module
 * not found. The types it lacks may cause any other error of the snippet.
 */
const INCOMPLETE = new Set([2304, 2307, 2552, 2882]);
/**
 * The errors of a decorator on a member it does not take: never caused by a file that is missing.
 */
const DECORATORS = new Set([1240, 1241, 1270]);

/**
 * The comment naming the template a snippet shows below the class.
 */
const TEMPLATE_BELOW = /^\/\/ \S+\.html$/m;

/**
 * Tells whether a value exported by a module of snippets is one in TypeScript using the packages. The ones registering
 * the routes of an application (`declare module`) are left out: they would be the routes of every other snippet.
 *
 * @param value - The value.
 * @returns Whether TypeScript can check it with the others.
 */
function isChecked(value: unknown): value is SourceFile {
  const { lang, code } = value as Partial<SourceFile>;
  return lang === 'ts' && !!code && code.includes("from '@xaendar/") && !code.includes('declare module');
}

/**
 * Collects the snippets to check.
 *
 * @returns Their code, keyed by the path TypeScript knows them by.
 */
function collectSnippets(): Map<string, string> {
  const snippets = new Map<string, string>();
  for (const [path, module] of Object.entries(MODULES)) {
    const page = path.slice('./'.length, -'.snippets.ts'.length).replaceAll('/', '~');
    const values = Object.entries(module).flatMap(([name, value]) => Array.isArray(value)
      ? value.map((item, index): [string, unknown] => [`${name}~${index}`, item])
      : [[name, value] as [string, unknown]]);
    for (const [name, value] of values) {
      if (isChecked(value)) {
        snippets.set(`${FOLDER}/${page}~${name}.${value.name.endsWith('x') ? 'tsx' : 'ts'}`, value.code.split(TEMPLATE_BELOW)[0]);
      }
    }
  }
  return snippets;
}

/**
 * Creates the program of the snippets and of the live examples: the options of the site with `noUncheckedIndexedAccess`,
 * as in a project of `xd new`, and the packages read from their sources.
 *
 * @param snippets - The snippets, keyed by path.
 * @returns The program.
 */
function createProgram(snippets: ReadonlyMap<string, string>): ts.Program {
  const readOptions = (path: string) => ts.getParsedCommandLineOfConfigFile(path, {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => undefined })!;
  const site = readOptions(`${SITE}/tsconfig.json`);
  const options: ts.CompilerOptions = {
    ...site.options,
    paths: readOptions(resolve(SITE, '../../tsconfig.json')).options.paths,
    pathsBasePath: resolve(SITE, '../..'),
    jsx: ts.JsxEmit.Preserve,
    noUncheckedIndexedAccess: true
  };
  const host = ts.createCompilerHost(options);
  const { fileExists, readFile, getSourceFile } = host;
  host.fileExists = path => snippets.has(path) || fileExists(path);
  host.readFile = path => snippets.get(path) ?? readFile(path);
  host.getSourceFile = (path, target, ...rest) => {
    const code = snippets.get(path);
    return code === undefined ? getSourceFile(path, target, ...rest) : ts.createSourceFile(path, code, target);
  };
  return ts.createProgram([...snippets.keys(), ...site.fileNames.filter(path => path.endsWith('.d.ts') || isExample(path))], options, host);
}

/**
 * Tells whether a file is one of a live example, whose box shows it.
 *
 * @param path - The path of the file.
 * @returns Whether it is in the folder of the examples, and no spec.
 */
function isExample(path: string): boolean {
  return path.startsWith(`${SITE}/src/examples/`) && !path.endsWith('.spec.ts');
}

/**
 * Tells whether a line is wrong on purpose: it carries a ✗, or the comment right above it does.
 *
 * @param lines - The lines of the snippet.
 * @param index - The index of the line.
 * @returns Whether an error is expected there.
 */
function isWrongOnPurpose(lines: readonly string[], index: number): boolean {
  if (lines[index].includes('✗')) {
    return true;
  }
  let above = index - 1;
  while (above >= 0 && /^\s*(\/\/|\/?\*)/.test(lines[above])) {
    if (lines[above].includes('✗')) {
      return true;
    }
    above--;
  }
  return false;
}

/**
 * Finds the errors of a snippet, or of a file of an example, that whoever copies it would meet.
 *
 * @param program - The program of the snippets.
 * @param file - The snippet.
 * @returns The errors, with the path of the snippet and the line.
 */
function findErrors(program: ts.Program, file: ts.SourceFile): string[] {
  const lines = file.text.split('\n');
  const diagnostics = [...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file)];
  const incomplete = diagnostics.some(({ code: error }) => INCOMPLETE.has(error));
  return diagnostics.flatMap(({ code: error, messageText, start }) => {
    const message = ts.flattenDiagnosticMessageText(messageText, '\n');
    const { line } = file.getLineAndCharacterOfPosition(start ?? 0);
    const certain = !incomplete || DECORATORS.has(error) || /^(Cannot find module|Module|) ?'"?@xaendar\//.test(message);
    return certain && !isWrongOnPurpose(lines, line) ? [`${file.fileName.slice(SITE.length + 1)}:${line + 1} TS${error} ${message}`] : [];
  });
}

describe('the TypeScript of the pages', () => {
  it('compiles against the packages, but for the lines marked with a ✗', () => {
    const snippets = collectSnippets();
    const program = createProgram(snippets);
    const examples = program.getRootFileNames().filter(isExample);

    expect(snippets.size).toBeGreaterThan(150);
    expect(examples.length).toBeGreaterThan(200);
    expect([...snippets.keys(), ...examples].flatMap(path => findErrors(program, program.getSourceFile(path)!))).toEqual([]);
  }, 180_000);
});
