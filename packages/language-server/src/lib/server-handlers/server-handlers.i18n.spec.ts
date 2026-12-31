import { createRegistry } from '@xaendar/compiler';
import { i18nExtension } from '@xaendar/i18n/compiler';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { type Connection, DiagnosticSeverity, type TextDocuments } from 'vscode-languageserver/node';
import { URI } from 'vscode-uri';
import { XaendarLanguageServer } from './server-handlers';

const projects = vi.hoisted(() => ({ get: vi.fn(), invalidate: vi.fn(), watches: vi.fn(() => false) }));

vi.mock('../project-extensions/project-extensions', () => ({ ProjectExtensions: vi.fn(function () { return projects; }) }));

const TEMPLATE = [
  '<h1 i18n="greeting@@home.title" title="Close" i18n.title="d">Hello, { name }!</h1>',
  '<img alt="x" />',
  '<b i18n="@@home.other">Other</b>'
].join('\n');
// What the user is writing, which does not compile
const DRAFTS = ['<img alt="x" |', '<p title="y" i18n.ti|></p>', '<h2 i18n="|'];
const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-language-server-i18n-')));
const write = (path: string, text: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const templatePath = join(root, 'src', 'app.xd.component.html');
const uri = pathToFileURL(templatePath).href;
const document = TextDocument.create(uri, 'html', 1, TEMPLATE);
const at = (text: string, delta = 1) => document.positionAt(document.getText().indexOf(text) + delta);

/**
 * A server on a fake connection, with the document open, that finds the compiler extensions of its project as the real one
 * would: the one of `@xaendar/i18n`.
 */
function setup() {
  const connection = {
    onInitialize: vi.fn(), onInitialized: vi.fn(), onDidChangeWatchedFiles: vi.fn(), onDefinition: vi.fn(), onHover: vi.fn(), onCompletion: vi.fn(), onCodeAction: vi.fn(), onDocumentFormatting: vi.fn(),
    workspace: { getConfiguration: vi.fn(async () => null), onDidChangeWorkspaceFolders: vi.fn() },
    client: { register: vi.fn() },
    onShutdown: vi.fn(),
    languages: { semanticTokens: { on: vi.fn() } },
    listen: vi.fn(),
    sendDiagnostics: vi.fn(),
    console: { error: vi.fn(), warn: vi.fn() }
  };
  const textDocuments = { get: (documentUri: string) => documentUri === uri ? document : undefined, all: () => [document], onDidChangeContent: vi.fn(), onDidClose: vi.fn(), listen: vi.fn() };
  return { server: new XaendarLanguageServer(connection as unknown as Connection, textDocuments as unknown as TextDocuments<TextDocument>), connection };
}

beforeAll(() => {
  projects.get.mockResolvedValue(createRegistry([i18nExtension]));
  write('tsconfig.json', JSON.stringify({ compilerOptions: { strict: true, target: 'esnext', module: 'esnext', moduleResolution: 'bundler', paths: { '@xaendar/core': ['./stubs/core.ts'], '@xaendar/reactivity': ['./stubs/signals.ts'] } }, include: ['src', 'stubs'] }));
  write('stubs/signals.ts', 'export type Signal<T> = () => T;\n');
  write('stubs/core.ts', 'type Decorator = (...args: any[]) => any;\nexport declare function WebComponent(options: { selector: string, templateUrl: string }): Decorator;\nexport declare class CustomElement extends HTMLElement {}\n');
  write('src/app.xd.component.ts', 'import { CustomElement, WebComponent } from \'@xaendar/core\';\n@WebComponent({ selector: \'my-app\', templateUrl: \'./app.xd.component.html\' })\nexport class App extends CustomElement {\n  name = \'x\';\n}\n');
  write('src/app.xd.component.html', TEMPLATE);
  write('xaendar.json', JSON.stringify({ i18n: { sourceLocale: 'en', locales: { it: 'locale/it.json' } } }));
  write('locale/messages.en.json', '{\n  "home.other": "Other",\n  "home.title": "Hello, {name}!"\n}\n');
  write('locale/it.json', '{\n  "home.title": "Ciao, {nome}!"\n}\n');
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('XaendarLanguageServer on a project', () => {
  it('tells why its tsconfig.json cannot be read, once until it changes, and analyzes its templates all the same', async () => {
    const { server, connection } = setup();
    const tsconfig = readFileSync(join(root, 'tsconfig.json'), 'utf-8');
    write('tsconfig.json', tsconfig.replace('"include":', '"include"'));
    try {
      await server.validate(uri);
      await server.validate(uri);
      expect(connection.console.warn).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^Xaendar: The TypeScript configuration of the project cannot be read:\n\S+tsconfig\.json:1 - TS1005: ':' expected\.$/));
      expect(connection.sendDiagnostics).toHaveBeenCalledTimes(2);

      // Saved, and still broken
      await server.onDidChangeWatchedFiles({ changes: [{ uri: pathToFileURL(join(root, 'tsconfig.json')).href, type: 2 }] });
      await server.validate(uri);
      expect(connection.console.warn).toHaveBeenCalledTimes(2);
    } finally {
      write('tsconfig.json', tsconfig);
    }
  });
});

describe('XaendarLanguageServer with the extension of @xaendar/i18n', () => {
  it('publishes the translations the catalogs of the project lack and the ones that are wrong, as warnings and errors', async () => {
    const { server, connection } = setup();

    await server.validate(uri);

    const { diagnostics } = connection.sendDiagnostics.mock.calls[0][0];
    expect(diagnostics.map(({ message, severity }: { message: string, severity: number }) => [message, severity])).toEqual(expect.arrayContaining([
      [expect.stringMatching(/^The translation of "home.title" in it is not valid \(unknown-placeholder/), DiagnosticSeverity.Error],
      ['No translation of "home.other" in it: Other', DiagnosticSeverity.Warning]
    ]));
  });

  it('shows a message on its marker, with its translations', async () => {
    const { server } = setup();

    const hover = await server.onHover({ textDocument: { uri }, position: at('home.title') });

    expect(hover?.contents).toEqual({ kind: 'markdown', value: expect.stringContaining('| `it` | `Ciao, {nome}!` |') });
  });

  it('leads from a message to its keys in the catalogs', async () => {
    const { server } = setup();

    const links = await server.onDefinition({ textDocument: { uri }, position: at('home.title') });

    expect(links.map(({ targetUri }) => targetUri)).toEqual([URI.file(join(root, 'locale', 'messages.en.json')).toString(), URI.file(join(root, 'locale', 'it.json')).toString()]);
    expect(links[1].targetRange.start.line).toBe(1);
  });

  it('colors the markers', async () => {
    const { server } = setup();

    const { data } = await server.onSemanticTokens({ textDocument: { uri } });

    // [line, character, length, type, modifiers] by token: `i18n` of the heading, `i18n.title` after it
    expect(data.slice(0, 10)).toEqual([0, 4, 4, 2, 0, 0, 42, 10, 2, 0]);
  });

  it('proposes the markers and the syntax of their values', async () => {
    const { server } = setup();
    const complete = (draft: string, version: number) => {
      const text = `${TEMPLATE}\n${draft.replace('|', '')}`;
      TextDocument.update(document, [{ text }], version);
      return server.onCompletion({ textDocument: { uri }, position: document.positionAt(TEMPLATE.length + 1 + draft.indexOf('|')) });
    };

    const names = await complete(DRAFTS[0], 2);
    const attribute = await complete(DRAFTS[1], 3);
    const values = await complete(DRAFTS[2], 4);

    expect(names.map(({ label }) => label)).toEqual(['i18n', 'i18n.alt']);
    expect(attribute.map(({ label }) => label)).toEqual(['i18n', 'i18n.title']);
    expect(values.map(({ label }) => label)).toEqual(['meaning|description@@id', 'meaning|description', 'description', '@@id']);
    expect(values[0].insertTextFormat).toBe(2);
  });
});
