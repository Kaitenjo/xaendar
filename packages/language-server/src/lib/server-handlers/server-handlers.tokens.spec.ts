import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { CodeActionKind, CompletionItemKind, type Connection, type Diagnostic, DiagnosticSeverity, FileChangeType, type TextDocuments } from 'vscode-languageserver/node';
import { URI } from 'vscode-uri';
import { XaendarLanguageServer } from './server-handlers';

const TOKENS = ':root {\n  /* The actions */\n  --app-accent: #5b45e8;\n  --app-gap: 4px;\n}\n';
const FILES = {
  'xaendar.json': JSON.stringify({ tokens: ['src/tokens.css'] }),
  'tsconfig.json': JSON.stringify({ compilerOptions: { strict: true, target: 'esnext', module: 'esnext', moduleResolution: 'bundler', paths: { '@xaendar/core': ['./stubs/core.ts'], '@xaendar/reactivity': ['./stubs/signals.ts'] } }, include: ['src', 'stubs'] }),
  'stubs/signals.ts': 'export type Signal<T> = () => T;\n',
  'stubs/core.ts': 'type Decorator = (...args: any[]) => any;\nexport declare function WebComponent(options: { selector: string, templateUrl: string }): Decorator;\nexport declare class CustomElement extends HTMLElement {}\n',
  'src/tokens.css': TOKENS,
  'src/app.scss': 'a { color: var(--app-acent); --card-gap: 1px }',
  'src/app.xd.component.html': '<b style.--app-accet="{ 1 }" style.color="{ `var(--app-gap)` }"></b>',
  'src/app.xd.component.ts': 'import { CustomElement, WebComponent } from \'@xaendar/core\';\n@WebComponent({ selector: \'my-app\', templateUrl: \'./app.xd.component.html\' })\nexport class App extends CustomElement {\n  x = () => this.style.setProperty(\'--app-accnt\', \'1px\');\n}\n'
};
let root: string;

/**
 * Creates a server on a fake connection, with files of the project open in the editor.
 *
 * @param paths - The paths of the files.
 * @returns The server, the documents, and what helps to call it.
 */
async function open(...paths: string[]) {
  const documents = new Map<string, TextDocument>();
  const connection = { client: { register: vi.fn() }, sendDiagnostics: vi.fn(), console: { error: vi.fn(), warn: vi.fn() } };
  const server = new XaendarLanguageServer(connection as unknown as Connection, { get: (uri: string) => documents.get(uri), all: () => Array.from(documents.values()) } as unknown as TextDocuments<TextDocument>);
  const uriOf = (path: string): string => pathToFileURL(join(root, path)).href;
  const write = async (path: string, text: string): Promise<void> => {
    const document = TextDocument.create(uriOf(path), 'css', 1, text);
    documents.set(document.uri, document);
    await server.onDidChangeContent(document);
  };
  for (const path of paths) {
    await write(path, FILES[path as keyof typeof FILES]);
  }

  return {
    server,
    connection,
    uriOf,
    write,
    documents,
    /** Gives the request about the first place a text is written in a file. */
    at: (path: string, text: string) => {
      const document = documents.get(uriOf(path))!;
      return { textDocument: { uri: document.uri }, position: document.positionAt(document.getText().indexOf(text) + text.length) };
    },
    /** Waits for the validations, and gives the messages published last for a file. */
    messages: async (path: string): Promise<string[] | undefined> => {
      await vi.advanceTimersByTimeAsync(300);
      await vi.waitFor(() => expect(connection.sendDiagnostics.mock.calls.some(([{ uri }]) => uri === uriOf(path))).toBe(true), 60_000);
      return connection.sendDiagnostics.mock.calls.findLast(([{ uri }]) => uri === uriOf(path))?.[0].diagnostics.map(({ message }: Diagnostic) => message);
    }
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-language-server-tokens-')));
  for (const [path, text] of Object.entries(FILES)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
});

afterEach(() => {
  vi.useRealTimers();
  rmSync(root, { recursive: true, force: true });
});

describe('XaendarLanguageServer with design tokens', () => {
  it('takes no stylesheet a build wrote for one of the project, and reads the library kept in build', async () => {
    const files = {
      'xaendar.json': JSON.stringify({ tokens: ['src/tokens.css'], libs: { ui: { root: 'build/ui', outDir: 'packages-out/ui' } } }),
      'packages-out/ui/a.css': ':root { --ui-old: red; --x: var(--none) }',
      'build/ui/a.css': ':root { --ui-ink: red }',
      'build/ui/build/a.css': ':root { --ui-older: red }',
      'src/a.css': 'a { color: var(--ui-old); background: var(--ui-ink); border-color: var(--ui-older) }'
    };
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    }

    const { write, messages } = await open();
    await write('packages-out/ui/a.css', files['packages-out/ui/a.css']);
    await write('src/a.css', files['src/a.css']);

    expect(await messages('packages-out/ui/a.css')).toEqual([]);
    expect(await messages('src/a.css')).toEqual([expect.stringContaining('--ui-old,'), expect.stringContaining('--ui-older,')]);
  });

  it('warns about the names of a stylesheet, of a template and of a component file', async () => {
    const { server, connection, uriOf, messages } = await open('src/app.scss', 'src/app.xd.component.ts', 'src/app.xd.component.html');

    expect(await messages('src/app.scss')).toEqual([expect.stringContaining('Did you mean --app-accent?')]);
    expect(connection.sendDiagnostics.mock.calls.find(([{ uri }]) => uri === uriOf('src/app.scss'))![0].diagnostics[0]).toMatchObject({ severity: DiagnosticSeverity.Warning, source: 'xaendar', range: { start: { line: 0, character: 15 }, end: { line: 0, character: 26 } } });
    expect(await messages('src/app.xd.component.ts')).toEqual([expect.stringContaining('Did you mean --app-accent?')]);

    await server.validate(uriOf('src/app.xd.component.html'));
    expect(await messages('src/app.xd.component.html')).toEqual(['Nothing reads --app-accet: the value given to it has no effect. Did you mean --app-accent?']);
  });

  it('checks the open documents again when a stylesheet of the project changes, open or on the disk', async () => {
    const { server, documents, uriOf, write, messages } = await open('src/app.scss', 'src/tokens.css');
    await write('src/tokens.css', `${TOKENS} a { --app-acent: red }`);
    expect(await messages('src/app.scss')).toEqual([]);

    const tokens = documents.get(uriOf('src/tokens.css'))!;
    documents.delete(tokens.uri);
    await server.onDidClose(tokens);
    expect(await messages('src/tokens.css')).toEqual([]);
    expect(await messages('src/app.scss')).toHaveLength(1);

    writeFileSync(join(root, 'src/more.css'), 'a { --app-acent: red }');
    await server.onDidChangeWatchedFiles({ changes: [{ uri: uriOf('src/more.css'), type: FileChangeType.Created }] });
    expect(await messages('src/app.scss')).toEqual([]);

    rmSync(join(root, 'src/more.css'));
    await server.onDidChangeWatchedFiles({ changes: [{ uri: uriOf('src'), type: FileChangeType.Created }] });
    expect(await messages('src/app.scss')).toHaveLength(1);

    writeFileSync(join(root, 'xaendar.json'), '{}');
    await server.onDidChangeWatchedFiles({ changes: [{ uri: uriOf('xaendar.json'), type: FileChangeType.Changed }] });
    expect(await messages('src/app.scss')).toEqual([]);
  });

  it('gives nothing to a stylesheet of a project without design tokens, nor to one closed before it is checked', async () => {
    writeFileSync(join(root, 'xaendar.json'), '{}');
    const { server, connection, at, uriOf, documents } = await open('src/app.scss');
    await vi.advanceTimersByTimeAsync(300);

    expect(connection.sendDiagnostics).not.toHaveBeenCalled();
    expect(await server.onHover(at('src/app.scss', '--card'))).toBeNull();
    expect(await server.onDefinition(at('src/app.scss', '--card'))).toEqual([]);
    expect(await server.onCompletion(at('src/app.scss', 'var(--app'))).toEqual([]);

    documents.clear();
    await server.validateStylesheet(uriOf('src/app.scss'));
    expect(connection.sendDiagnostics).not.toHaveBeenCalled();
  });

  it('describes a custom property and finds where it is declared', async () => {
    const { server, at } = await open('src/app.scss', 'src/app.xd.component.html');

    expect(await server.onHover(at('src/app.xd.component.html', '--app-g'))).toMatchObject({ contents: { value: '```css\n/* tokens.css · :root */\n--app-gap: 4px;\n```' }, range: { start: { line: 0 } } });
    expect(await server.onDefinition(at('src/app.xd.component.html', '--app-g'))).toEqual([expect.objectContaining({ targetUri: URI.file(join(root, 'src/tokens.css')).toString(), targetRange: { start: { line: 3, character: 2 }, end: { line: 3, character: 11 } } })]);
    // Declared by no stylesheet
    expect(await server.onHover(at('src/app.scss', 'var(--app'))).toBeNull();
    expect(await server.onDefinition(at('src/app.scss', 'var(--app'))).toEqual([]);
  });

  it('proposes a token declared again with the value the page uses, not the one a theme or a component gives it', async () => {
    writeFileSync(join(root, 'xaendar.json'), JSON.stringify({ tokens: ['src/tokens.css', 'src/brand.css'] }));
    writeFileSync(join(root, 'src/brand.css'), ':root { --app-accent: red }\n.dark { --app-accent: pink }');
    writeFileSync(join(root, 'src/card.css'), ':host { --app-accent: green }');
    const { server, at } = await open('src/app.scss');

    expect((await server.onCompletion(at('src/app.scss', 'var(--app'))).find(({ label }) => label === '--app-accent')?.detail).toBe('red');
  });

  it('proposes the custom properties of the project, the tokens first, and in a template the ones of CSS too', async () => {
    const { server, at } = await open('src/app.scss', 'src/app.xd.component.html');
    const items = await server.onCompletion(at('src/app.scss', 'var(--app'));

    expect(items.map(({ label, kind, detail, sortText }) => [label, kind, detail, sortText])).toEqual([
      ['--app-accent', CompletionItemKind.Color, '#5b45e8', '0--app-accent'],
      ['--app-gap', CompletionItemKind.Variable, '4px', '0--app-gap'],
      ['--card-gap', CompletionItemKind.Variable, '1px', '1--card-gap']
    ]);
    expect(items[0].textEdit).toEqual({ newText: '--app-accent', range: { start: { line: 0, character: 15 }, end: { line: 0, character: 26 } } });

    const labels = (await server.onCompletion(at('src/app.xd.component.html', 'style.'))).map(({ label }) => label);
    expect(labels).toEqual(expect.arrayContaining(['color', '--app-accent']));
    expect((await server.onCompletion(at('src/app.xd.component.html', 'var(--app'))).map(({ label }) => label)).toContain('--app-gap');
  });

  it('proposes to write the name most likely meant', async () => {
    const { server, at, uriOf } = await open('src/app.scss');
    const { textDocument, position } = at('src/app.scss', 'var(--app');
    const ask = (character: number, only?: string[]) => server.onCodeAction({ textDocument, range: { start: { line: 0, character }, end: { line: 0, character } }, context: { diagnostics: [], only } });

    expect(await ask(position.character)).toEqual([{ title: 'Change to \'--app-accent\'', kind: CodeActionKind.QuickFix, edit: { changes: { [uriOf('src/app.scss')]: [{ range: { start: { line: 0, character: 15 }, end: { line: 0, character: 26 } }, newText: '--app-accent' }] } } }]);
    expect(await ask(0)).toEqual([]);
    expect(await ask(40)).toEqual([]);
    expect(await ask(position.character, [CodeActionKind.SourceOrganizeImports])).toEqual([]);
  });
});
