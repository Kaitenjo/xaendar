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
 * The comment above the template a snippet shows below its code.
 */
const TEMPLATE_BELOW = /^\/\/ (\S+\.html$|A template: )/m;
/**
 * The comment of a line that does not compile, with what TypeScript says there.
 */
const ERROR_SHOWN = /\/\/ error: (.+)$/;
/**
 * The page of a user, which the snippets of the router load.
 */
const USER_PAGE = 'export declare class UserPageComponent extends HTMLElement {}';
/**
 * The API of the users, which the snippets of the router call.
 */
const USER_API = `export type User = { readonly name: string };
export declare class UserApi {
  public get(id: string, options?: { signal: AbortSignal }): Promise<User>;
  public roles(): Promise<string[]>;
}`;
/**
 * What the snippets checked in an application of their own take from it, by path from its folder: a `.d.ts` declares the
 * names they do not import, so that nothing of them is incomplete. The ones declaring `module '@xaendar/router'` need one:
 * they would register their routes, or their `meta`, for every other snippet.
 */
const APPLICATIONS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'patterns~router~router~LANGUAGE_PREFIX': {
    'names.d.ts': `declare const HomePage: CustomElementConstructor;
declare const AboutPage: CustomElementConstructor;
declare const NotFoundPage: CustomElementConstructor;
declare const provideRoot: typeof import('@xaendar/di').provideRoot;
declare const provideRouter: typeof import('@xaendar/router').provideRouter;
declare const withGuards: typeof import('@xaendar/router').withGuards;`
  },
  'patterns~router~router~TYPED_ROUTES': {
    'names.d.ts': `declare const HomePage: CustomElementConstructor;
declare const UserPage: CustomElementConstructor;
declare const AdminPage: CustomElementConstructor;
declare const NotFoundPage: CustomElementConstructor;
interface User { readonly name: string }
declare class Api { public getUser(id: string, options: { signal: AbortSignal }): Promise<User> }
declare class Session { public signedIn(): boolean; public isAdmin(): boolean }
declare const router: import('@xaendar/router').Router;
declare const id: string;
declare const pathFromServer: string;`
  },
  'tools~integrations~integrations~INTEGRATIONS_SET_INPUTS': {
    'elements.d.ts': `import type { QtyPickerComponent } from './qty-picker/qty-picker.xd.component';
declare global { interface HTMLElementTagNameMap { 'ex-qty-picker': QtyPickerComponent } }`,
    'qty-picker/qty-picker.xd.component.ts': `import { CustomElement, type InputSignal } from '@xaendar/core';
export declare class QtyPickerComponent extends CustomElement { public accessor value: InputSignal<number>; }`
  },
  'reference~api~packages~router~TITLES': {
    'home-page.xd.component.ts': 'export declare class HomePageComponent extends HTMLElement {}',
    'users/user-page.xd.component.ts': USER_PAGE,
    'users/user.api.ts': USER_API
  },
  'reference~api~packages~router~PRELOAD': {
    'users/user-page.xd.component.ts': USER_PAGE,
    'users/user.api.ts': USER_API
  },
  'reference~api~packages~router~ERROR_PAGES': {
    'users/user-page.xd.component.ts': USER_PAGE,
    'users/user-error-page.xd.component.ts': 'export declare class UserErrorPageComponent extends HTMLElement {}',
    'users/user.api.ts': USER_API
  }
};

/**
 * Tells whether a value exported by a module of snippets is one in TypeScript using the packages.
 *
 * @param value - The value.
 * @returns Whether TypeScript can check it.
 */
function isChecked(value: unknown): value is SourceFile {
  const { lang, code } = value as Partial<SourceFile>;
  return lang === 'ts' && !!code && code.includes("from '@xaendar/");
}

/**
 * Collects the snippets to check.
 *
 * @returns Their code, keyed by the path TypeScript knows them by: a folder of its own for a snippet of {@link APPLICATIONS}.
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
        const key = `${page}~${name}`;
        const file = key in APPLICATIONS ? `${key}/snippet` : key;
        snippets.set(`${FOLDER}/${file}.${value.name.endsWith('x') ? 'tsx' : 'ts'}`, value.code.split(TEMPLATE_BELOW)[0]);
      }
    }
  }
  return snippets;
}

/**
 * Creates what makes the programs of the snippets: the options of the site with `noUncheckedIndexedAccess`, as in a
 * project of `xd new`, and the packages read from their sources, parsed once for all the programs.
 *
 * @param files - The files that exist only for TypeScript, keyed by path.
 * @returns A function creating the program of some of these files, and the files of the site.
 */
function createPrograms(files: ReadonlyMap<string, string>): { create: (paths: readonly string[]) => ts.Program; site: readonly string[] } {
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
  const { fileExists, readFile, getSourceFile, directoryExists } = host;
  const parsed = new Map<string, ts.SourceFile | undefined>();
  host.fileExists = path => files.has(path) || fileExists(path);
  host.directoryExists = path => path.startsWith(FOLDER) || !!directoryExists?.(path);
  host.readFile = path => files.get(path) ?? readFile(path);
  host.getSourceFile = (path, target, ...rest) => {
    if (!parsed.has(path)) {
      const code = files.get(path);
      parsed.set(path, code === undefined ? getSourceFile(path, target, ...rest) : ts.createSourceFile(path, code, target));
    }
    return parsed.get(path);
  };
  const declarations = site.fileNames.filter(path => path.endsWith('.d.ts'));
  return { create: paths => ts.createProgram([...paths, ...declarations], options, host), site: site.fileNames };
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
 * Reads what TypeScript says of an error, with the quotes of a text in a type as a snippet writes them.
 *
 * @param messageText - The message of the error.
 * @returns The whole message.
 */
function readMessage(messageText: ts.Diagnostic['messageText']): string {
  return ts.flattenDiagnosticMessageText(messageText, '\n').replaceAll('\\"', '"');
}

/**
 * Tells whether an error of a line is there on purpose: the line carries a ✗ or the message of the error, or the comment
 * right above it a ✗.
 *
 * @param lines - The lines of the snippet.
 * @param index - The index of the line.
 * @param message - What TypeScript says there.
 * @returns Whether the snippet shows the error.
 */
function isWrongOnPurpose(lines: readonly string[], index: number, message: string): boolean {
  const shown = ERROR_SHOWN.exec(lines[index])?.[1];
  if (lines[index].includes('✗') || (shown && message.includes(shown))) {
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
    const message = readMessage(messageText);
    const { line } = file.getLineAndCharacterOfPosition(start ?? 0);
    const certain = !incomplete || DECORATORS.has(error) || /^(Cannot find module|Module|) ?'"?@xaendar\//.test(message);
    return certain && !isWrongOnPurpose(lines, line, message) ? [`${file.fileName.slice(SITE.length + 1)}:${line + 1} TS${error} ${message}`] : [];
  });
}

describe('the TypeScript of the pages', () => {
  const snippets = collectSnippets();
  const applications = Object.entries(APPLICATIONS).flatMap(([key, files]) =>
    Object.entries(files).map(([path, code]): [string, string] => [`${FOLDER}/${key}/${path}`, code]));
  const { create, site } = createPrograms(new Map([...snippets, ...applications]));

  it('compiles against the packages, but for the lines marked with a ✗', () => {
    const together = [...snippets.keys()].filter(path => !path.slice(FOLDER.length + 1).includes('/'));
    const examples = site.filter(isExample);
    const program = create([...together, ...examples]);

    expect(together.length).toBeGreaterThan(150);
    expect(examples.length).toBeGreaterThan(200);
    expect(together.filter(path => snippets.get(path)!.includes('declare module \'@xaendar/'))).toEqual([]);
    expect([...together, ...examples].flatMap(path => findErrors(program, program.getSourceFile(path)!))).toEqual([]);
  }, 180_000);

  it.each(Object.keys(APPLICATIONS))('compiles in an application of its own, but for the errors it shows: %s', key => {
    const path = `${FOLDER}/${key}/snippet.ts`;
    const program = create([path, ...applications.map(([file]) => file).filter(file => file.startsWith(`${FOLDER}/${key}/`))]);
    const file = program.getSourceFile(path)!;
    const diagnostics = program.getSemanticDiagnostics(file);
    const messages = diagnostics.map(({ messageText }) => readMessage(messageText)).join('\n');

    expect(diagnostics.filter(({ code }) => INCOMPLETE.has(code)).map(({ messageText }) => messageText)).toEqual([]);
    expect(findErrors(program, file)).toEqual([]);
    for (const [, message] of file.text.matchAll(new RegExp(ERROR_SHOWN, 'gm'))) {
      expect(messages).toContain(message);
    }
  }, 180_000);
});
