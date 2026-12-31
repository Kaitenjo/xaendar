import { disposeProjectLanguageServices } from '@xaendar/language-core';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { type Connection, FileChangeType, type InitializeParams, type TextDocuments } from 'vscode-languageserver/node';
import { URI } from 'vscode-uri';
import { XaendarLanguageServer } from './server-handlers';

const TIMEOUT = 60_000;
const TEMPLATE = [
  '@import { fromMts } from \'./from-mts.mjs\';',
  '@import { fromJs } from \'./from-js.js\';',
  '@import { fromTsx } from \'./from-tsx.tsx\';',
  '{ fromMts(1) }{ fromJs(1) }{ fromTsx(1) }<b #name>{ user.name }</b>',
  ''
].join('\n');
let root: string;

/**
 * Writes a file of the project.
 */
const write = (path: string, text: string): void => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};

/**
 * Opens the template in a server on a fake connection, whose workspace is the project, and validates it.
 */
async function open() {
  const uri = URI.file(join(root, 'src/app.xd.component.html')).toString();
  const document = TextDocument.create(uri, 'html', 1, TEMPLATE);
  const refresh = vi.fn(async () => {});
  const connection = {
    client: { register: vi.fn() },
    workspace: {},
    languages: { semanticTokens: { refresh } },
    sendDiagnostics: vi.fn(),
    console: { error: vi.fn(), warn: vi.fn() }
  };
  const textDocuments = { get: (documentUri: string) => documentUri === uri ? document : undefined, all: () => [document] };
  const server = new XaendarLanguageServer(connection as unknown as Connection, textDocuments as unknown as TextDocuments<TextDocument>);
  server.onInitialize({
    workspaceFolders: [{ uri: URI.file(root).toString(), name: 'root' }],
    capabilities: { workspace: { didChangeWatchedFiles: { dynamicRegistration: true }, semanticTokens: { refreshSupport: true } } }
  } as unknown as InitializeParams);
  await server.onInitialized();
  await server.validate(uri);

  const problems = (): string[] => connection.sendDiagnostics.mock.lastCall![0].diagnostics.map(({ message }: { message: string }) => message);
  /**
   * Tells the server of a change, then waits for the validation it starts.
   */
  const report = async (path: string, type: FileChangeType): Promise<string[]> => {
    connection.sendDiagnostics.mockClear();
    await server.onDidChangeWatchedFiles({ changes: [{ uri: URI.file(join(root, path)).toString(), type }] });
    await vi.waitFor(() => expect(connection.sendDiagnostics).toHaveBeenCalled(), { timeout: TIMEOUT / 4 });
    return problems();
  };
  return { server, document, refresh, problems, report };
}

beforeEach(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-language-server-modules-')));
  write('tsconfig.json', JSON.stringify({ compilerOptions: { strict: true, target: 'esnext', module: 'esnext', moduleResolution: 'bundler', allowJs: true, checkJs: true, jsx: 'preserve', types: [], paths: { '@xaendar/core': ['./stubs/core.ts'], '@xaendar/reactivity': ['./stubs/signals.ts'] } }, include: ['src', 'stubs'] }));
  write('stubs/signals.ts', 'export type Signal<T> = () => T;\n');
  write('stubs/core.ts', 'type Decorator = (...args: any[]) => any;\nexport declare function WebComponent(options: { selector: string, templateUrl: string }): Decorator;\nexport declare class CustomElement extends HTMLElement {}\n');
  write('src/app.xd.component.ts', 'import { CustomElement, WebComponent } from \'@xaendar/core\';\nimport type { User } from \'./user\';\n@WebComponent({ selector: \'my-app\', templateUrl: \'./app.xd.component.html\' })\nexport class App extends CustomElement {\n  user!: User;\n}\n');
  write('src/app.xd.component.html', TEMPLATE);
  write('src/user.ts', 'export type { User } from \'./model/user\';\n');
  write('src/model/user.ts', 'export type User = { name: string };\n');
  write('src/from-mts.mts', 'export function fromMts(value: number): number { return value; }\n');
  write('src/from-js.js', '/** @param {number} value */\nexport function fromJs(value) { return value; }\n');
  write('src/from-tsx.tsx', 'export function fromTsx(value: number): number { return value; }\n');
});

afterEach(() => {
  disposeProjectLanguageServices();
  rmSync(root, { recursive: true, force: true });
});

describe('XaendarLanguageServer when a module of the project changes', () => {
  it.each([
    ['src/from-mts.mts', 'export function fromMts(value: string): string { return value; }\n'],
    ['src/from-js.js', '/** @param {string} value */\nexport function fromJs(value) { return value; }\n'],
    ['src/from-tsx.tsx', 'export function fromTsx(value: string): string { return value; }\n']
  ])('checks again the template importing %s, changed or deleted', async (path, text) => {
    const { problems, report } = await open();
    expect(problems()).toEqual([]);

    write(path, text);
    expect(await report(path, FileChangeType.Changed)).toEqual(['Argument of type \'number\' is not assignable to parameter of type \'string\'.']);

    rmSync(join(root, path));
    expect(await report(path, FileChangeType.Deleted)).toContainEqual(expect.stringMatching(/^Cannot find module "\.\/from-/));
  }, TIMEOUT);

  it('checks again the template whose component alone reads the module, through another one', async () => {
    const { problems, report } = await open();
    expect(problems()).toEqual([]);

    write('src/model/user.ts', 'export type User = { fullName: string };\n');
    expect(await report('src/model/user.ts', FileChangeType.Changed)).toEqual(['Property \'name\' does not exist on type \'User\'.']);

    write('src/model/user.ts', 'export type User = { name: string };\n');
    expect(await report('src/model/user.ts', FileChangeType.Changed)).toEqual([]);
  }, TIMEOUT);

  it('checks again the template when a folder of modules is deleted, reported alone', async () => {
    const { report } = await open();

    rmSync(join(root, 'src/model'), { recursive: true });
    write('src/from-tsx.tsx', 'export function fromTsx(value: string): string { return value; }\n');
    expect(await report('src/model', FileChangeType.Deleted)).toHaveLength(1);
  }, TIMEOUT);

  it('shows nothing of the component once the last one of the template is deleted', async () => {
    const { server, document, refresh, report } = await open();
    const textDocument = { uri: document.uri };
    const position = document.positionAt(TEMPLATE.indexOf('name }') + 1);
    expect((await server.onSemanticTokens({ textDocument })).data).not.toEqual([]);
    expect(await server.onHover({ textDocument, position })).not.toBeNull();

    rmSync(join(root, 'src/app.xd.component.ts'));
    expect(await report('src/app.xd.component.ts', FileChangeType.Deleted)).toEqual([]);

    expect(refresh).toHaveBeenCalledOnce();
    expect((await server.onSemanticTokens({ textDocument })).data).toEqual([]);
    expect(await server.onHover({ textDocument, position })).toBeNull();
    expect(await server.onCompletion({ textDocument, position })).toEqual([]);
  }, TIMEOUT);
});
