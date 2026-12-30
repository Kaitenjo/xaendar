import * as parser from '@typescript-eslint/parser';
import { Linter } from 'eslint';
import { join, resolve } from 'node:path';
import { type CompilerOptions, createCompilerHost, createProgram, createSourceFile, parseJsonConfigFileContent, type Program, readConfigFile, sys } from 'typescript';
import { vi } from 'vitest';
import { plugin } from '../plugin/plugin';

// The first code of each spec file loads the types of the packages and of the DOM: seconds, on a busy machine
vi.setConfig({ testTimeout: 60000 });

/**
 * The root of the repository, whose `tsconfig.json` resolves the packages, written as TypeScript writes the paths.
 */
const ROOT = resolve(import.meta.dirname, '../../../..').replaceAll('\\', '/');

/**
 * The file the specs lint, which exists only in memory.
 */
const FILE = `${ROOT}/packages/eslint-plugin/src/linted.ts`;

/**
 * What every code linted may use, before it.
 */
const PREAMBLE = [
  'import { CustomDirective, CustomElement, type InputSignal, type Output, Property, type QuerySignal } from \'@xaendar/core\';',
  'import { sanitizeHtml, trustHtml } from \'@xaendar/directives\';',
  'import { httpResource } from \'@xaendar/http\';',
  'import { computed, effect, effect as run, type EffectOwner, fromAsyncIterable, resource, type Signal as Writable, signal, untracked, watch, writableComputed } from \'@xaendar/reactivity\';',
  ''
].join('\n');

/**
 * The options of TypeScript of the repository.
 */
const OPTIONS = parseJsonConfigFileContent(readConfigFile(join(ROOT, 'tsconfig.json'), sys.readFile).config, { ...sys, readDirectory: () => [] }, ROOT).options;

/**
 * The program of the last code, whose files the next one uses again.
 */
let last: Program | undefined;

/**
 * Lints a code with a rule of the plugin, with the types of the packages.
 *
 * @param rule - The name of the rule.
 * @param code - The code, after the imports of what it uses.
 * @param compilerOptions - The options of TypeScript the code has besides the ones of the repository.
 * @returns The messages, each with the code it is on; the code fixed; and the one of each suggestion.
 */
export function lint(rule: string, code: string, compilerOptions?: CompilerOptions): { readonly messages: readonly (readonly [code: string, message: string])[], readonly fixed: string, readonly suggestions: readonly string[] } {
  const source = PREAMBLE + code;
  const options = { ...OPTIONS, ...compilerOptions };
  const host = createCompilerHost(options, true);
  const { getSourceFile, fileExists } = host;
  host.fileExists = path => path === FILE || fileExists(path);
  host.getSourceFile = (path, ...rest) => path === FILE ? createSourceFile(path, source, rest[0], true) : last?.getSourceFile(path) ?? getSourceFile(path, ...rest);
  last = createProgram([FILE, join(ROOT, 'packages/signals/src/globals.d.ts')], options, host, last);

  const linter = new Linter({ cwd: ROOT });
  const config: Linter.Config = {
    files: ['**/*.ts'],
    plugins: { '@xaendar': plugin },
    languageOptions: { parser, parserOptions: { programs: [last] } },
    rules: { [`@xaendar/${rule}`]: 'error' }
  };
  const messages = linter.verify(source, config, FILE);
  const lines = source.split('\n');
  const offsetOf = (line: number, column: number): number => lines.slice(0, line - 1).reduce((offset, { length }) => offset + length + 1, column - 1);
  const apply = ({ range, text }: { readonly range: readonly [number, number], readonly text: string }, target: string): string => target.slice(0, range[0]) + text + target.slice(range[1]);
  return {
    messages: messages.map(({ line, column, endLine, endColumn, message }) => [source.slice(offsetOf(line, column), offsetOf(endLine!, endColumn!)), message]),
    fixed: messages.reduceRight((target, { fix }) => fix ? apply(fix, target) : target, source).slice(PREAMBLE.length),
    suggestions: messages.flatMap(({ suggestions }) => suggestions?.map(({ fix }) => apply(fix, source).slice(PREAMBLE.length)) ?? [])
  };
}
