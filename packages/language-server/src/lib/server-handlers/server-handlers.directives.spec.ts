import { type CompilerExtension, createRegistry } from '@xaendar/compiler';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { type Connection, DiagnosticSeverity, type TextDocuments } from 'vscode-languageserver/node';
import { URI } from 'vscode-uri';
import { XaendarLanguageServer } from './server-handlers';

const projects = vi.hoisted(() => ({ get: vi.fn(), invalidate: vi.fn(), watches: vi.fn(() => false) }));

vi.mock('../project-extensions/project-extensions', () => ({ ProjectExtensions: vi.fn(function () { return projects; }) }));

const TIMEOUT = 60_000;
const IMPORT = '@import { LinkDirective } from \'./links\';';
const TEMPLATE = `${IMPORT}\n<a @@link(to="/users")>x</a>\n<a @@link(to="/nowhere")>y</a>`;
const COMPONENT = 'import { route } from \'@acme/links\';\nexport const home = route(\'/home/\');\n';
const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-language-server-directives-')));
const write = (path: string, text: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const routesPath = join(root, 'src', 'routes.ts');
const uri = pathToFileURL(join(root, 'src', 'app.xd.component.html')).href;
const componentUri = pathToFileURL(join(root, 'src', 'home.xd.component.ts')).href;
let document: TextDocument;

/**
 * The paths the project declares, read in its program.
 */
const pathsOf = (program: { getSourceFiles(): readonly { fileName: string, text: string }[] }): string[] => [...program.getSourceFiles().find(({ fileName }) => fileName.endsWith('/routes.ts'))!.text.matchAll(/'(.*?)'/g)].map(([, path]) => path);

/**
 * An extension looking after a directive, the way the package of a router does.
 */
const extension: CompilerExtension = {
  name: 'links',
  apiVersion: 1,
  directives: [{
    module: './links',
    name: 'LinkDirective',
    check: ({ text }, { project, report }) => {
      if (text !== undefined && !pathsOf(project.program).includes(text)) {
        report({ message: `No route is ${text}`, severity: 'error', replacesTypeErrors: true });
      }
    },
    editor: {
      complete: ({ project, text }) => pathsOf(project.program).filter(path => path.startsWith(text)).map(name => ({ name, detail: 'route' })),
      hover: ({ text, valueSpan }) => ({ contents: `The route ${text}`, span: valueSpan! }),
      definition: () => [{ fileName: routesPath, span: { start: 24, end: 32 } }],
      semanticTokens: ({ valueSpan }) => [{ span: valueSpan!, type: 'function' }]
    }
  }],
  checkModuleImports: ['@acme/links'],
  checkModule: ({ code }, { report }) => {
    const start = code.indexOf('/\'');
    report({ message: 'A route ends with no slash', severity: 'warning', span: { start, end: start + 1 } });
  }
};

/**
 * A server on a fake connection, with the template and a component file open, whose project has the extension.
 */
function setup(registered = extension) {
  projects.get.mockResolvedValue(createRegistry([registered]));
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
  const documents = [document, TextDocument.create(componentUri, 'typescript', 1, COMPONENT)];
  const textDocuments = { get: (documentUri: string) => documents.find(({ uri: open }) => open === documentUri), all: () => documents, onDidChangeContent: vi.fn(), onDidClose: vi.fn(), listen: vi.fn() };
  return { server: new XaendarLanguageServer(connection as unknown as Connection, textDocuments as unknown as TextDocuments<TextDocument>), connection };
}

const at = (text: string) => ({ textDocument: { uri }, position: document.positionAt(document.getText().indexOf(text) + 1) });

beforeAll(() => {
  write('package.json', '{ "name": "app" }');
  write('tsconfig.json', JSON.stringify({ compilerOptions: { strict: true, target: 'esnext', module: 'esnext', moduleResolution: 'bundler', types: [], paths: { '@xaendar/core': ['./stubs/core.ts'] } }, include: ['src', 'stubs'] }));
  write('stubs/core.ts', 'export type InputSignal<T> = () => T;\ntype Decorator = (...args: any[]) => any;\nexport declare function WebComponent(options: object): Decorator;\nexport declare function Directive(options: object): Decorator;\nexport declare const Property: { required: () => Decorator };\nexport declare class CustomElement extends HTMLElement {}\n');
  write('src/links.ts', 'import { Directive, Property, type InputSignal } from \'@xaendar/core\';\n@Directive({ selector: \'link\' })\nexport class LinkDirective {\n  @Property.required() accessor to!: InputSignal<\'/users\' | \'/admin\'>;\n}\n');
  write('src/routes.ts', 'export const routes = [ \'/users\', \'/admin\' ];\n');
  write('src/app.xd.component.ts', 'import { CustomElement, WebComponent } from \'@xaendar/core\';\n@WebComponent({ selector: \'my-app\', templateUrl: \'./app.xd.component.html\' })\nexport class App extends CustomElement {}\n');
  write('src/app.xd.component.html', TEMPLATE);
});

beforeEach(() => {
  document = TextDocument.create(uri, 'html', 1, TEMPLATE);
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('XaendarLanguageServer with an extension looking after a directive', () => {
  it('publishes what it finds in an argument in place of the type error, and what it finds in a component file', async () => {
    const { server, connection } = setup();

    await server.validate(uri);
    await server.validateComponent(componentUri);

    expect(connection.sendDiagnostics.mock.calls[0][0].diagnostics).toEqual([expect.objectContaining({ message: 'No route is /nowhere', severity: DiagnosticSeverity.Error, range: { start: { line: 2, character: 14 }, end: { line: 2, character: 22 } } })]);
    expect(connection.sendDiagnostics.mock.calls[1][0].diagnostics).toEqual([expect.objectContaining({ message: 'A route ends with no slash', severity: DiagnosticSeverity.Warning, range: { start: { line: 1, character: 32 }, end: { line: 1, character: 33 } } })]);
  }, TIMEOUT);

  it('answers a hover, a definition and the semantic tokens on an argument', async () => {
    const { server } = setup();

    expect((await server.onHover(at('/users')))?.contents).toEqual({ kind: 'markdown', value: 'The route /users' });
    expect(await server.onDefinition(at('/users'))).toEqual([expect.objectContaining({ targetUri: URI.file(routesPath).toString(), targetSelectionRange: { start: { line: 0, character: 24 }, end: { line: 0, character: 32 } } })]);
    // [line, character, length, type, modifiers] by token, each one from the one before: the directive, `to` and its value
    expect((await server.onSemanticTokens({ textDocument: { uri } })).data.slice(5, 13)).toEqual([0, 5, 2, 0, 0, 0, 4, 6]);
  }, TIMEOUT);

  it.each([
    ['between the quotes of the argument', '<a @@link(to="/ad|'],
    ['in a string of its expression', '<a @@link(to="{ true ? \'/ad| }")>']
  ])('completes a value %s, in a template that does not compile', async (_description, draft) => {
    const { server } = setup();
    const text = `${TEMPLATE}\n${draft}`;
    TextDocument.update(document, [{ text: text.replace('|', '') }], 2);

    const items = await server.onCompletion({ textDocument: { uri }, position: document.positionAt(text.indexOf('|')) });

    expect(items.map(({ label, detail }) => [label, detail])).toEqual([['/admin', 'route']]);
    expect(items[0].textEdit).toMatchObject({ newText: '/admin', range: { start: document.positionAt(text.indexOf('/ad|')), end: document.positionAt(text.indexOf('|')) } });
  }, TIMEOUT);

  it('logs once what it throws and goes on without it', async () => {
    const broken = () => {
      throw new Error('broken');
    };
    const { server, connection } = setup({ ...extension, checkModule: broken, directives: [{ module: './links', name: 'LinkDirective', check: broken, editor: { hover: broken } }] });

    await server.validate(uri);
    await server.validateComponent(componentUri);
    await server.onHover(at('/users'));
    await server.onHover(at('/users'));

    expect(connection.sendDiagnostics.mock.calls[0][0].diagnostics).toEqual([expect.objectContaining({ message: expect.stringContaining('/nowhere') })]);
    expect(connection.console.error.mock.calls.map(([message]) => message)).toEqual([
      expect.stringContaining('"links" failed in directives.check'),
      expect.stringContaining('"links" failed in checkModule'),
      expect.stringContaining('"links" failed in directives.editor.hover')
    ]);
  }, TIMEOUT);
});
