import { createRegistry } from '@xaendar/compiler';
import { analyzeTemplate, disposeProjectLanguageServices, findUnusedImports, getComponentDefinition, getComponentDiagnostics, getTemplateAttributeValueCompletions, getTemplateCompletions, getTemplateDefinition, getTemplateDiagnostics, getTemplateDirectiveValueCompletions, getTemplateExpressionCompletions, getTemplateFormatting, getTemplateHover, getTemplateImportCompletions, getTemplateImportPathCompletions, getTemplateKeywordCompletions, getTemplateSelectorCompletions, getTemplateSemanticTokens, getTemplateSourceBindingCompletions, getTemplateStyleCompletions, getTemplateTriggerCompletions, getTemplateContentTemplateCompletions, getTemplateExportPartsCompletions, invalidateTemplateMetadata, normalizeFileName, organizeTemplateImports, removeDocumentOverlay, removeTemplateAnalysis, removeTemplateImport, resolveModulesAgain, setDocumentOverlay, type TemplateAnalysis, type TemplateAnalysisResult } from '@xaendar/language-core';
import { DiagnosticCategory } from 'typescript';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { CompletionItemKind, type Connection, DiagnosticSeverity, DiagnosticTag, FileChangeType, InsertTextFormat, type TextDocuments } from 'vscode-languageserver/node';
import { URI } from 'vscode-uri';
import { XaendarLanguageServer } from './server-handlers';
import type { ProjectExtensionsHandlers } from '../types/project-extensions-handlers.type';

const registry = vi.hoisted(() => ({ build: vi.fn(), index: vi.fn(), indexFolder: vi.fn(), remove: vi.fn(), removeFolder: vi.fn(), resolve: vi.fn() }));

vi.mock('node:fs', { spy: true });
vi.mock('node:os', { spy: true });

const projects = vi.hoisted(() => ({ get: vi.fn(), invalidate: vi.fn(), watches: vi.fn(), handlers: undefined as unknown as ProjectExtensionsHandlers }));

vi.mock('../project-extensions/project-extensions', () => ({
  ProjectExtensions: vi.fn(function (handlers: ProjectExtensionsHandlers) {
    projects.handlers = handlers;
    return projects;
  })
}));

vi.mock('../template-registry/template-registry', () => ({
  TemplateRegistry: vi.fn(function () {
    return registry;
  })
}));

vi.mock('@xaendar/language-core', async importOriginal => ({
  ...await importOriginal<typeof import('@xaendar/language-core')>(),
  analyzeTemplate: vi.fn(),
  getTemplateDiagnostics: vi.fn(() => []),
  getTemplateDefinition: vi.fn(() => []),
  getComponentDefinition: vi.fn(async () => []),
  getComponentDiagnostics: vi.fn(async () => []),
  getTemplateHover: vi.fn(() => undefined),
  getTemplateSemanticTokens: vi.fn(() => []),
  getTemplateCompletions: vi.fn(() => []),
  getTemplateSourceBindingCompletions: vi.fn(async () => undefined),
  getTemplateExpressionCompletions: vi.fn(async () => undefined),
  getTemplateKeywordCompletions: vi.fn(() => undefined),
  getTemplateAttributeValueCompletions: vi.fn(() => undefined),
  getTemplateDirectiveValueCompletions: vi.fn(async () => undefined),
  getTemplateImportCompletions: vi.fn(async () => undefined),
  getTemplateImportPathCompletions: vi.fn(() => undefined),
  getTemplateSelectorCompletions: vi.fn(async () => undefined),
  getTemplateContentTemplateCompletions: vi.fn(async () => undefined),
  getTemplateExportPartsCompletions: vi.fn(async () => undefined),
  getTemplateTriggerCompletions: vi.fn(() => undefined),
  getTemplateStyleCompletions: vi.fn(() => undefined),
  setDocumentOverlay: vi.fn(),
  removeDocumentOverlay: vi.fn(),
  removeTemplateAnalysis: vi.fn(),
  invalidateTemplateMetadata: vi.fn(),
  findUnusedImports: vi.fn(() => undefined),
  getTemplateFormatting: vi.fn(() => undefined),
  organizeTemplateImports: vi.fn(() => undefined),
  removeTemplateImport: vi.fn(() => undefined),
  disposeProjectLanguageServices: vi.fn(),
  resolveModulesAgain: vi.fn()
}));

const TEMPLATE_URI = 'file:///src/app.xd.component.html';
const COMPONENT_URI = 'file:///src/app.xd.component.ts';
const pathOf = (uri: string) => URI.parse(uri).fsPath;
const components = new Map([[pathOf(COMPONENT_URI), ['App']]]);

type Handlers = Record<string, (...args: unknown[]) => unknown>;

/**
 * Creates a fake connection and fake documents, capturing the handlers the server registers.
 */
function setup(...documents: TextDocument[]) {
  const handlers: Handlers = {};
  const capture = (name: string) => vi.fn((handler: Handlers[string]) => {
    handlers[name] = handler;
  });
  const connection = {
    onInitialize: capture('initialize'),
    onInitialized: capture('initialized'),
    onDidChangeWatchedFiles: capture('watchedFiles'),
    onDefinition: capture('definition'),
    onHover: capture('hover'),
    onCompletion: capture('completion'),
    onCodeAction: capture('codeAction'),
    onDocumentFormatting: capture('formatting'),
    workspace: { getConfiguration: vi.fn(async (): Promise<unknown> => null), onDidChangeWorkspaceFolders: capture('workspaceFolders') },
    client: { register: vi.fn() },
    onShutdown: capture('shutdown'),
    languages: { semanticTokens: { on: capture('semanticTokens'), refresh: vi.fn(async () => {}) } },
    listen: vi.fn(),
    sendDiagnostics: vi.fn(),
    console: { error: vi.fn(), warn: vi.fn() }
  };
  const openDocuments = new Map(documents.map(document => [document.uri, document]));
  const textDocuments = {
    get: (uri: string) => openDocuments.get(uri),
    all: () => [...openDocuments.values()],
    onDidChangeContent: capture('change'),
    onDidClose: capture('close'),
    listen: vi.fn()
  };
  const server = new XaendarLanguageServer(connection as unknown as Connection, textDocuments as unknown as TextDocuments<TextDocument>);
  return { server, connection, textDocuments, handlers, openDocuments };
}

const template = (text = '<b>{ title }</b>', version = 1) => TextDocument.create(TEMPLATE_URI, 'html', version, text);
const analysisOf = (source: string, dependencies: string[] = []): TemplateAnalysisResult => ({
  analysis: { templatePath: pathOf(TEMPLATE_URI), source, metadatas: [], dependencies: new Set(dependencies) } as unknown as TemplateAnalysis,
  error: undefined,
  ast: []
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  registry.resolve.mockReturnValue(components);
  projects.get.mockResolvedValue(undefined);
  projects.watches.mockReturnValue(false);
  vi.mocked(getTemplateImportCompletions).mockResolvedValue(undefined);
  vi.mocked(getTemplateImportPathCompletions).mockReturnValue(undefined);
  vi.mocked(getTemplateSelectorCompletions).mockResolvedValue(undefined);
  vi.mocked(findUnusedImports).mockReturnValue(undefined);
  vi.mocked(organizeTemplateImports).mockReturnValue(undefined);
  vi.mocked(getTemplateFormatting).mockReturnValue(undefined);
  vi.mocked(removeTemplateImport).mockReturnValue(undefined);
  vi.mocked(getTemplateSourceBindingCompletions).mockResolvedValue(undefined);
  vi.mocked(getTemplateExpressionCompletions).mockResolvedValue(undefined);
  vi.mocked(getTemplateKeywordCompletions).mockReturnValue(undefined);
  vi.mocked(getTemplateAttributeValueCompletions).mockReturnValue(undefined);
  vi.mocked(getTemplateDiagnostics).mockReturnValue([]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('XaendarLanguageServer', () => {
  it('registers its handlers and starts listening', async () => {
    const document = template();
    const { server, connection, textDocuments, handlers } = setup(document);
    server.listen();
    const spies = {
      onInitialize: vi.spyOn(server, 'onInitialize'),
      onInitialized: vi.spyOn(server, 'onInitialized').mockResolvedValue(),
      onDidChangeWatchedFiles: vi.spyOn(server, 'onDidChangeWatchedFiles').mockResolvedValue(),
      onDefinition: vi.spyOn(server, 'onDefinition').mockResolvedValue([]),
      onHover: vi.spyOn(server, 'onHover').mockResolvedValue(null),
      onCompletion: vi.spyOn(server, 'onCompletion').mockResolvedValue([]),
      onCodeAction: vi.spyOn(server, 'onCodeAction').mockResolvedValue([]),
      onDocumentFormatting: vi.spyOn(server, 'onDocumentFormatting').mockResolvedValue([]),
      onSemanticTokens: vi.spyOn(server, 'onSemanticTokens').mockResolvedValue({ data: [] }),
      onShutdown: vi.spyOn(server, 'onShutdown').mockReturnValue(),
      onDidChangeContent: vi.spyOn(server, 'onDidChangeContent').mockResolvedValue(),
      onDidClose: vi.spyOn(server, 'onDidClose').mockResolvedValue()
    };

    handlers.initialize({});
    handlers.initialized();
    handlers.watchedFiles({ changes: [] });
    handlers.definition({});
    handlers.hover({});
    handlers.completion({});
    handlers.codeAction({});
    handlers.formatting({});
    handlers.semanticTokens({});
    handlers.shutdown();
    handlers.change({ document });
    handlers.close({ document });

    Object.values(spies).forEach(spy => expect(spy).toHaveBeenCalledTimes(1));
    expect(spies.onDidChangeContent).toHaveBeenCalledWith(document);
    expect(spies.onDidClose).toHaveBeenCalledWith(document);
    expect(textDocuments.listen).toHaveBeenCalledWith(connection);
    expect(connection.listen).toHaveBeenCalled();
  });

  it('logs the errors of the handlers of the documents and of the validations instead of ending the process', async () => {
    const document = template();
    const component = TextDocument.create(COMPONENT_URI, 'typescript', 1, 'class App {}');
    const { server, connection, handlers } = setup(document, component);
    server.listen();
    vi.spyOn(server, 'onDidChangeContent').mockRejectedValue(new Error('change'));
    vi.spyOn(server, 'onDidClose').mockRejectedValue('close');
    vi.mocked(analyzeTemplate).mockRejectedValue(new Error('analysis'));
    vi.mocked(getComponentDiagnostics).mockRejectedValueOnce(new Error('decorators'));

    handlers.change({ document });
    handlers.close({ document });
    await server.onDidChangeWatchedFiles({ changes: [{ uri: 'file:///xaendar.json', type: FileChangeType.Changed }] });
    await vi.advanceTimersByTimeAsync(250);

    const logged = connection.console.error.mock.calls.map(([message]) => message as string);
    expect(logged).toHaveLength(4);
    expect(logged[0]).toMatch(/^Xaendar: Error: change\n\s+at /);
    expect(logged[1]).toBe('Xaendar: close');
    expect(logged.slice(2).map(message => message.split('\n')[0]).sort()).toEqual(['Xaendar: Error: analysis', 'Xaendar: Error: decorators']);
  });

  it('leaves out the documents that are not files on disk, such as the copies a diff shows', async () => {
    const copy = TextDocument.create(`git:${pathOf(COMPONENT_URI)}?%7B%22ref%22%3A%22HEAD%22%7D`, 'typescript', 1, 'class App {}');
    const { server, connection } = setup(copy);

    await server.onDidChangeContent(copy);
    await server.onDidClose(copy);
    await vi.advanceTimersByTimeAsync(250);

    expect(setDocumentOverlay).not.toHaveBeenCalled();
    expect(removeDocumentOverlay).not.toHaveBeenCalled();
    expect(invalidateTemplateMetadata).not.toHaveBeenCalled();
    expect(connection.sendDiagnostics).not.toHaveBeenCalled();
  });

  describe('onInitialize', () => {
    it('declares the capabilities of the server', () => {
      const { server } = setup();

      expect(server.onInitialize({ workspaceFolders: null } as never).capabilities).toEqual({
        textDocumentSync: 2,
        definitionProvider: true,
        hoverProvider: true,
        completionProvider: { triggerCharacters: ['.', '(', '<', '@', '*', '/'] },
        codeActionProvider: { codeActionKinds: ['quickfix', 'source.organizeImports'] },
        documentFormattingProvider: true,
        semanticTokensProvider: {
          legend: { tokenTypes: ['property', 'event', 'decorator', 'variable', 'function'], tokenModifiers: ['readonly'] },
          full: true
        },
        workspace: { workspaceFolders: { supported: true, changeNotifications: true } }
      });
    });

    it.each([
      ['the workspace folders', { workspaceFolders: [{ uri: 'file:///a', name: 'a' }, { uri: 'file:///b', name: 'b' }] }, [pathOf('file:///a'), pathOf('file:///b')]],
      ['the root URI', { workspaceFolders: null, rootUri: 'file:///root' }, [pathOf('file:///root')]],
      ['nothing', { workspaceFolders: null, rootUri: null }, []]
    ])('indexes the workspace from %s once initialized, then validates the open templates', async (_name, params, roots) => {
      const { server, openDocuments } = setup(template(), TextDocument.create(COMPONENT_URI, 'typescript', 1, ''));
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf('<b>{ title }</b>'));
      server.onInitialize(params as never);

      await server.onInitialized();
      await vi.runAllTimersAsync();

      expect(registry.build).toHaveBeenCalledWith(roots);
      expect(analyzeTemplate).toHaveBeenCalledTimes(1);
      expect(analyzeTemplate).toHaveBeenCalledWith(pathOf(TEMPLATE_URI), openDocuments.get(TEMPLATE_URI)!.getText(), components, undefined);
    });

    it('asks the client to watch the files and the folders, and follows the workspace folders, when the client can', async () => {
      const { server, connection, handlers } = setup();
      server.onInitialize({ workspaceFolders: null, capabilities: { workspace: { didChangeWatchedFiles: { dynamicRegistration: true }, workspaceFolders: true } } } as never);
      const onFolders = vi.spyOn(server, 'onDidChangeWorkspaceFolders').mockRejectedValue(new Error('folders'));

      await server.onInitialized();
      handlers.workspaceFolders({ added: [], removed: [] });
      await vi.runAllTimersAsync();

      expect(connection.client.register).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ method: 'workspace/didChangeWatchedFiles' }), {
        watchers: [
          { globPattern: '**/*', kind: 5 },
          { globPattern: '**/*.{ts,cts,mts,tsx,js,cjs,mjs,jsx,json}', kind: 2 },
          { globPattern: '**/*.{html,css,scss,sass,less,pcss,postcss,sss,styl,stylus}', kind: 2 },
          { globPattern: '**/{pnpm-lock.yaml,yarn.lock,bun.lock}', kind: 2 }
        ]
      });
      expect(onFolders).toHaveBeenCalledWith({ added: [], removed: [] });
      expect(connection.console.error).toHaveBeenCalledWith(expect.stringMatching(/^Xaendar: Error: folders/));
    });

    it('neither registers watchers nor follows the workspace folders when the client cannot', async () => {
      const { server, connection } = setup();
      server.onInitialize({ workspaceFolders: null, capabilities: {} } as never);

      await server.onInitialized();

      expect(connection.client.register).not.toHaveBeenCalled();
      expect(connection.workspace.onDidChangeWorkspaceFolders).not.toHaveBeenCalled();
    });

    it('indexes the workspace folders added, forgets the ones removed, and validates the open templates again', async () => {
      const { server } = setup(template());
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf('<b>{ title }</b>'));
      server.onInitialize({ workspaceFolders: [{ uri: 'file:///a', name: 'a' }, { uri: 'file:///b', name: 'b' }] } as never);

      await server.onDidChangeWorkspaceFolders({ added: [{ uri: 'file:///c', name: 'c' }], removed: [{ uri: 'file:///a', name: 'a' }] });
      await vi.runAllTimersAsync();

      expect(registry.removeFolder).toHaveBeenCalledExactlyOnceWith(pathOf('file:///a'));
      expect(registry.indexFolder).toHaveBeenCalledExactlyOnceWith(pathOf('file:///c'));
      expect(analyzeTemplate).toHaveBeenCalledOnce();
      await server.onInitialized();
      expect(registry.build).toHaveBeenCalledWith([pathOf('file:///b'), pathOf('file:///c')]);
    });

    it('lets the extensions of a project run only when it is in a folder opened, or holds one, read again as they change', async () => {
      const { server } = setup();
      server.onInitialize({ workspaceFolders: [{ uri: 'file:///work/app/src', name: 'src' }, { uri: 'file:///libs', name: 'libs' }] } as never);

      const trusted = ['file:///work/app', 'file:///work/app/src/nested', 'file:///libs', 'file:///libs-hostile', 'file:///downloads/app'].map(uri => projects.handlers.trusts(pathOf(uri), pathOf(uri)));
      expect(trusted).toEqual([true, true, true, false, false]);
      projects.invalidate.mockClear();
      await server.onDidChangeWorkspaceFolders({ added: [{ uri: 'file:///downloads', name: 'downloads' }], removed: [] });
      expect(projects.invalidate).toHaveBeenCalledOnce();
      expect(projects.handlers.trusts(pathOf('file:///downloads/app'), pathOf('file:///downloads/app'))).toBe(true);
    });

    describe('the code a folder above the ones opened names', () => {
      const getuid = Object.getOwnPropertyDescriptor(process, 'getuid');
      const actAs = (uid: number | undefined) => Object.defineProperty(process, 'getuid', { value: uid === undefined ? undefined : () => uid, configurable: true });
      const owner = 1000;
      let root: string;

      beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), 'xaendar-server-'));
        mkdirSync(join(root, 'project/src'), { recursive: true });
        // The real owner is the administrator where the specs run as one
        ownAs(owner);
      });

      afterEach(() => {
        vi.mocked(lstatSync).mockReset();
        vi.mocked(homedir).mockReset();
        if (getuid) {
          Object.defineProperty(process, 'getuid', getuid);
        } else {
          Reflect.deleteProperty(process, 'getuid');
        }

        rmSync(root, { recursive: true, force: true });
      });

      const ownAs = (uid: number) => vi.mocked(lstatSync).mockImplementation(((path: string) => existsSync(path) ? { uid } : undefined) as unknown as typeof lstatSync);
      const trusts = (opened: string, dir: string, projectDir: string) => {
        const { server } = setup();
        server.onInitialize({ workspaceFolders: [{ uri: URI.file(join(root, opened)).toString(), name: 'opened' }] } as never);
        return projects.handlers.trusts(join(root, dir), join(root, projectDir));
      };

      it.each(['package.json', 'xaendar.json', 'node_modules'])('runs only when its %s belongs to the user or to the administrator, a folder opened asking nothing', name => {
        writeFileSync(join(root, name), '{}');

        actAs(owner);
        expect(trusts('project', '', 'project')).toBe(true);
        actAs(owner + 1);
        expect(trusts('project', '', 'project')).toBe(false);
        expect(trusts('', '', '')).toBe(true);
        ownAs(0);
        expect(trusts('project', '', 'project')).toBe(true);
        ownAs(owner);
        // Nothing there names code
        expect(trusts('project/src', 'project', 'project')).toBe(true);
      });

      it('runs only for the project itself and in the home folder where no owner is told, as on Windows', () => {
        writeFileSync(join(root, 'xaendar.json'), '{}');

        actAs(undefined);
        expect(trusts('project', '', 'project')).toBe(false);
        vi.mocked(homedir).mockReturnValue(root);
        expect(trusts('project', '', 'project')).toBe(true);
        vi.mocked(homedir).mockReturnValue(join(root, 'project'));
        expect(trusts('project', '', 'project')).toBe(false);
        expect(trusts('project/src', 'project', 'project')).toBe(true);
      });
    });

    it('keeps the components of a folder removed that another one still open holds, and of the ones open inside a folder removed', async () => {
      const folder = (path: string) => ({ uri: `file:///${path}`, name: path });
      const { server } = setup();
      server.onInitialize({ workspaceFolders: [folder('mono'), folder('mono/packages/a'), folder('mono/packages/b')] } as never);

      await server.onDidChangeWorkspaceFolders({ added: [], removed: [folder('mono/packages/a')] });
      expect(registry.removeFolder).not.toHaveBeenCalled();
      expect(registry.indexFolder).not.toHaveBeenCalled();

      await server.onDidChangeWorkspaceFolders({ added: [folder('other')], removed: [folder('mono')] });
      expect(registry.removeFolder).toHaveBeenCalledExactlyOnceWith(pathOf('file:///mono'));
      expect(registry.indexFolder.mock.calls).toEqual([[pathOf('file:///other')], [pathOf('file:///mono/packages/b')]]);
    });

    it('validates the open templates also when the indexing fails', async () => {
      const { server } = setup(template());
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf('<b>{ title }</b>'));
      registry.build.mockRejectedValueOnce(new Error('EACCES'));

      await expect(server.onInitialized()).rejects.toThrow('EACCES');
      await vi.runAllTimersAsync();

      expect(analyzeTemplate).toHaveBeenCalledTimes(1);
    });
  });

  describe('validate', () => {
    it('publishes the diagnostics of the template, located in the document', async () => {
      const document = template('<b>\n{ nope }</b>', 3);
      const { server, connection } = setup(document);
      const result = analysisOf(document.getText());
      vi.mocked(analyzeTemplate).mockResolvedValue(result);
      vi.mocked(getTemplateDiagnostics).mockReturnValue([{ span: { start: 6, end: 10 }, message: 'boom', category: DiagnosticCategory.Error, code: 2339 }]);

      expect(await server.validate(TEMPLATE_URI)).toBe(result);
      expect(getTemplateDiagnostics).toHaveBeenCalledWith(result, expect.any(Function));
      expect(connection.sendDiagnostics).toHaveBeenCalledWith({
        uri: TEMPLATE_URI,
        version: 3,
        diagnostics: [{ range: { start: { line: 1, character: 2 }, end: { line: 1, character: 6 } }, message: 'boom', severity: DiagnosticSeverity.Error, code: 2339, source: 'xaendar' }]
      });
    });

    it('tags what the template doesn\'t need as unnecessary, so that the editor fades it', async () => {
      const document = template('@import { A } from \'./a\';\n<b></b>');
      const { server, connection } = setup(document);
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf(document.getText()));
      vi.mocked(getTemplateDiagnostics).mockReturnValue([{ span: { start: 10, end: 11 }, message: '\'A\' is declared but never used.', category: DiagnosticCategory.Suggestion, unnecessary: true }]);

      await server.validate(TEMPLATE_URI);

      expect(connection.sendDiagnostics).toHaveBeenCalledWith({
        uri: TEMPLATE_URI,
        version: 1,
        diagnostics: [{ range: { start: { line: 0, character: 10 }, end: { line: 0, character: 11 } }, message: '\'A\' is declared but never used.', severity: DiagnosticSeverity.Hint, code: undefined, source: 'xaendar', tags: [DiagnosticTag.Unnecessary] }]
      });
    });

    it('clears the diagnostics of a template no component uses, or no longer open', async () => {
      const { server, connection } = setup(template());
      server.onInitialize({ workspaceFolders: null, capabilities: { workspace: { didChangeWatchedFiles: { dynamicRegistration: true } } } } as never);
      registry.resolve.mockReturnValue(undefined);

      expect(await server.validate(TEMPLATE_URI)).toBeUndefined();
      expect(await server.validate('file:///closed.xd.component.html')).toBeUndefined();
      expect(analyzeTemplate).not.toHaveBeenCalled();
      expect(registry.indexFolder).not.toHaveBeenCalled();
      expect(connection.sendDiagnostics).toHaveBeenCalledWith({ uri: TEMPLATE_URI, diagnostics: [] });
      expect(connection.sendDiagnostics).toHaveBeenCalledWith({ uri: 'file:///closed.xd.component.html', diagnostics: [] });
    });
  });

  describe('the components of a template for a client that watches no file, which reports none created or changed', () => {
    it('reads again the ones known, whose classes may have been renamed on disk', async () => {
      const document = template();
      const { server } = setup(document);
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf(document.getText()));
      const renamed = new Map([[pathOf(COMPONENT_URI), ['Renamed']]]);
      registry.index.mockImplementationOnce(async () => registry.resolve.mockReturnValue(renamed));

      await server.validate(TEMPLATE_URI);

      expect(registry.index).toHaveBeenCalledExactlyOnceWith(pathOf(COMPONENT_URI));
      expect(registry.indexFolder).not.toHaveBeenCalled();
      expect(analyzeTemplate).toHaveBeenCalledWith(pathOf(TEMPLATE_URI), document.getText(), renamed, undefined);
    });

    it('looks for them next to it when none is known, or left once read again', async () => {
      const document = template();
      const { server } = setup(document);
      const result = analysisOf(document.getText());
      vi.mocked(analyzeTemplate).mockResolvedValue(result);
      registry.resolve.mockReturnValueOnce(undefined).mockReturnValueOnce(undefined);

      expect(await server.validate(TEMPLATE_URI)).toBe(result);
      expect(registry.index).not.toHaveBeenCalled();
      expect(registry.indexFolder).toHaveBeenCalledExactlyOnceWith(dirname(pathOf(TEMPLATE_URI)), false);
      expect(analyzeTemplate).toHaveBeenCalledWith(pathOf(TEMPLATE_URI), document.getText(), components, undefined);

      registry.resolve.mockReturnValueOnce(components).mockReturnValueOnce(undefined);
      await server.validate(TEMPLATE_URI);
      expect(registry.index).toHaveBeenCalledExactlyOnceWith(pathOf(COMPONENT_URI));
      expect(registry.indexFolder).toHaveBeenCalledTimes(2);
    });

    it.each([
      { watches: false, message: 'found' },
      { watches: true, message: 'missing' }
    ])('looks again for the modules created or installed since when the template has a problem, only for a client that reports none: $watches', async ({ watches, message }) => {
      const document = template();
      const { server, connection } = setup(document);
      server.onInitialize({ workspaceFolders: null, capabilities: { workspace: { didChangeWatchedFiles: { dynamicRegistration: watches } } } } as never);
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf(document.getText()));
      await server.validate(TEMPLATE_URI);
      expect(resolveModulesAgain).not.toHaveBeenCalled();

      const problem = (text: string) => [{ span: { start: 0, end: 1 }, message: text, category: DiagnosticCategory.Error }];
      vi.mocked(getTemplateDiagnostics).mockReturnValue(problem('missing'));
      vi.mocked(resolveModulesAgain).mockImplementationOnce(() => void vi.mocked(getTemplateDiagnostics).mockReturnValue(problem('found')));
      await server.validate(TEMPLATE_URI);

      expect(connection.sendDiagnostics).toHaveBeenLastCalledWith(expect.objectContaining({ diagnostics: [expect.objectContaining({ message })] }));
      vi.mocked(resolveModulesAgain).mockReset();
    });

    it.each([
      { folder: 'file:///src', components: undefined, looksNextToIt: true },
      { folder: 'file:///src', components, looksNextToIt: false },
      { folder: 'file:///other', components: undefined, looksNextToIt: false }
    ])('looks for the ones next to it when the client watches the files only when the index lacks the ones of a template of the workspace, as through a link, %#', async ({ folder, components: known, looksNextToIt }) => {
      const document = template();
      const { server } = setup(document);
      server.onInitialize({ workspaceFolders: [{ uri: folder, name: 'opened' }], capabilities: { workspace: { didChangeWatchedFiles: { dynamicRegistration: true } } } } as never);
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf(document.getText()));
      registry.resolve.mockReturnValue(known);

      await server.validate(TEMPLATE_URI);

      expect(registry.index).not.toHaveBeenCalled();
      expect(registry.indexFolder.mock.calls).toEqual(looksNextToIt ? [[dirname(pathOf(TEMPLATE_URI)), false]] : []);
    });
  });

  describe('document changes', () => {
    it('validates a template once the user stops typing in it', async () => {
      const document = template();
      const { server } = setup(document);
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf(document.getText()));

      await server.onDidChangeContent(document);
      await server.onDidChangeContent(document);
      expect(analyzeTemplate).not.toHaveBeenCalled();

      await vi.runAllTimersAsync();
      expect(analyzeTemplate).toHaveBeenCalledTimes(1);
    });

    it('applies the unsaved text of a TypeScript file and validates again the templates depending on it', async () => {
      const dependent = template();
      const other = TextDocument.create('file:///src/other.xd.component.html', 'html', 1, '<i></i>');
      const unrelated = TextDocument.create('file:///src/unrelated.xd.component.html', 'html', 1, '<u></u>');
      const base = TextDocument.create('file:///src/base.ts', 'typescript', 1, 'export class Base {}');
      const { server } = setup(dependent, other, unrelated, base);
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf(dependent.getText(), [normalizeFileName(pathOf('file:///src/base.ts'))]));
      registry.resolve.mockImplementation((templatePath: string) => templatePath === pathOf(TEMPLATE_URI) ? components : undefined);
      await server.validate(TEMPLATE_URI);
      vi.mocked(analyzeTemplate).mockClear();

      await server.onDidChangeContent(base);
      await vi.runAllTimersAsync();

      expect(setDocumentOverlay).toHaveBeenCalledWith(pathOf('file:///src/base.ts'), 'export class Base {}');
      expect(invalidateTemplateMetadata).toHaveBeenCalledWith(pathOf('file:///src/base.ts'));
      expect(registry.index).not.toHaveBeenCalledWith(pathOf('file:///src/base.ts'));
      expect(vi.mocked(analyzeTemplate).mock.calls.map(([templatePath]) => templatePath)).toEqual([pathOf(TEMPLATE_URI)]);
    });

    it('does not validate again a template that neither depends on the changed TypeScript file nor is used by it', async () => {
      const unrelated = TextDocument.create('file:///src/unrelated.ts', 'typescript', 1, 'export class Unrelated {}');
      const { server } = setup(template(), unrelated);
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf(template().getText()));
      registry.resolve.mockReturnValue(components);
      await server.validate(TEMPLATE_URI);
      vi.mocked(analyzeTemplate).mockClear();

      await server.onDidChangeContent(unrelated);
      await vi.runAllTimersAsync();

      expect(analyzeTemplate).not.toHaveBeenCalled();
    });

    it('indexes a component file again and validates the templates it uses', async () => {
      const component = TextDocument.create(COMPONENT_URI, 'typescript', 2, 'export class App {}');
      const { server } = setup(template(), component);
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf(template().getText()));

      await server.onDidChangeContent(component);
      await vi.runAllTimersAsync();

      expect(registry.index).toHaveBeenCalledWith(pathOf(COMPONENT_URI));
      expect(analyzeTemplate).toHaveBeenCalledTimes(1);
    });

    it('forgets a closed template, and reads a closed TypeScript file from disk again', async () => {
      const document = template();
      const component = TextDocument.create(COMPONENT_URI, 'typescript', 1, '');
      const { server, connection } = setup(document, component);

      await server.onDidChangeContent(document);
      await server.onDidClose(document);
      await vi.runAllTimersAsync();
      expect(analyzeTemplate).not.toHaveBeenCalled();
      expect(removeTemplateAnalysis).toHaveBeenCalledWith(pathOf(TEMPLATE_URI));
      expect(removeDocumentOverlay).toHaveBeenCalledWith(pathOf(TEMPLATE_URI));
      expect(connection.sendDiagnostics).toHaveBeenCalledWith({ uri: TEMPLATE_URI, diagnostics: [] });

      await server.onDidClose(component);
      expect(removeDocumentOverlay).toHaveBeenCalledWith(pathOf(COMPONENT_URI));
      expect(registry.index).toHaveBeenCalledWith(pathOf(COMPONENT_URI));
    });

    it('forgets the analysis of a template closed while it is made, publishing nothing of it', async () => {
      const document = template();
      const { server, connection, openDocuments } = setup(document);
      vi.mocked(analyzeTemplate).mockImplementation(async () => {
        openDocuments.delete(TEMPLATE_URI);
        return analysisOf(document.getText());
      });

      expect(await server.validate(TEMPLATE_URI)).toBeUndefined();
      expect(removeTemplateAnalysis).toHaveBeenCalledExactlyOnceWith(pathOf(TEMPLATE_URI));
      expect(connection.sendDiagnostics).not.toHaveBeenCalled();
    });

    it('gives no analysis of a template closed while its diagnostics are sent', async () => {
      const document = template();
      const { server, connection, openDocuments } = setup(document);
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf(document.getText()));
      connection.sendDiagnostics.mockImplementation(async () => {
        openDocuments.delete(TEMPLATE_URI);
      });

      expect(await server.validate(TEMPLATE_URI)).toBeUndefined();
    });

    it('validates again the open templates whose analysis reads a template saved, created or deleted, leaving the others alone', async () => {
      const childPath = normalizeFileName(pathOf('file:///src/child.xd.component.html'));
      const unrelated = TextDocument.create('file:///src/unrelated.xd.component.html', 'html', 1, '<u></u>');
      const { server } = setup(template(), unrelated);
      vi.mocked(analyzeTemplate).mockImplementation(async templatePath => analysisOf('', templatePath === pathOf(TEMPLATE_URI) ? [childPath] : []));
      await server.validate(TEMPLATE_URI);
      await server.validate(unrelated.uri);
      vi.mocked(analyzeTemplate).mockClear();

      await server.onDidChangeWatchedFiles({ changes: [{ uri: 'file:///src/child.xd.component.html', type: FileChangeType.Changed }] });
      await vi.runAllTimersAsync();

      expect(vi.mocked(analyzeTemplate).mock.calls.map(([templatePath]) => templatePath)).toEqual([pathOf(TEMPLATE_URI)]);
    });

    it('reads the unsaved text of a template, validating it with the open templates reading it, and its file on disk once closed', async () => {
      const childUri = 'file:///src/child.xd.component.html';
      const child = TextDocument.create(childUri, 'html', 1, '<b part="label"></b>');
      const { server, openDocuments } = setup(template(), child);
      vi.mocked(analyzeTemplate).mockImplementation(async templatePath => analysisOf('', templatePath === pathOf(TEMPLATE_URI) ? [normalizeFileName(pathOf(childUri))] : []));
      await server.validate(TEMPLATE_URI);
      vi.mocked(analyzeTemplate).mockClear();

      await server.onDidChangeContent(child);
      await vi.runAllTimersAsync();

      expect(setDocumentOverlay).toHaveBeenCalledExactlyOnceWith(pathOf(childUri), '<b part="label"></b>');
      expect(vi.mocked(analyzeTemplate).mock.calls.map(([templatePath]) => templatePath).sort()).toEqual([pathOf(childUri), pathOf(TEMPLATE_URI)].sort());

      vi.mocked(analyzeTemplate).mockClear();
      openDocuments.delete(childUri);
      await server.onDidClose(child);
      await vi.runAllTimersAsync();

      expect(removeDocumentOverlay).toHaveBeenCalledExactlyOnceWith(pathOf(childUri));
      expect(vi.mocked(analyzeTemplate).mock.calls.map(([templatePath]) => templatePath)).toEqual([pathOf(TEMPLATE_URI)]);
    });

    it('applies the changes of the watched files, removing the deleted components from the index', async () => {
      const { server } = setup();

      await server.onDidChangeWatchedFiles({ changes: [{ uri: COMPONENT_URI, type: FileChangeType.Deleted }, { uri: 'file:///src/base.ts', type: FileChangeType.Changed }] });

      expect(registry.remove).toHaveBeenCalledWith(pathOf(COMPONENT_URI));
      expect(registry.remove).toHaveBeenCalledTimes(1);
      expect(invalidateTemplateMetadata).toHaveBeenCalledWith(pathOf('file:///src/base.ts'));
    });

    it('validates every open template again when a TypeScript file changes, whatever lists it, or is created: the ones importing it found nothing until then', async () => {
      const document = template('@import { Child } from \'./child.xd.component\'');
      const { server } = setup(document);
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf(document.getText()));
      await server.validate(TEMPLATE_URI);
      vi.mocked(analyzeTemplate).mockClear();

      const uri = 'file:///src/child.xd.component.ts';
      await server.onDidChangeWatchedFiles({ changes: [{ uri, type: FileChangeType.Changed }] });
      await vi.runAllTimersAsync();
      expect(resolveModulesAgain).not.toHaveBeenCalled();
      expect(analyzeTemplate).toHaveBeenCalledOnce();

      await server.onDidChangeWatchedFiles({ changes: [{ uri, type: FileChangeType.Created }] });
      await vi.runAllTimersAsync();
      expect(resolveModulesAgain).toHaveBeenCalledOnce();
      expect(analyzeTemplate).toHaveBeenCalledTimes(2);
    });

    it.each(['tsconfig.json', 'tsconfig.app.json', 'jsconfig.json'])('analyzes every open template again when a %s changes, also for its hover', async name => {
      const document = template();
      const { server } = setup(document, TextDocument.create(COMPONENT_URI, 'typescript', 1, ''));
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf(document.getText()));
      await server.validate(TEMPLATE_URI);

      await server.onDidChangeWatchedFiles({ changes: [{ uri: `file:///${name}`, type: FileChangeType.Changed }] });
      await server.onHover({ textDocument: { uri: TEMPLATE_URI }, position: { line: 0, character: 4 } });

      expect(analyzeTemplate).toHaveBeenCalledTimes(2);
      await vi.runAllTimersAsync();
      expect(analyzeTemplate).toHaveBeenCalledTimes(2);
      expect(getComponentDiagnostics).toHaveBeenCalledOnce();
    });

    describe('a folder created or deleted', () => {
      let root: string;

      beforeEach(() => {
        vi.useRealTimers();
        root = mkdtempSync(join(tmpdir(), 'xaendar-server-'));
        ['src/cards', 'node_modules/lib', '.git/refs', 'dist/app'].forEach(folder => mkdirSync(join(root, folder), { recursive: true }));
        writeFileSync(join(root, 'src/readme.md'), '');
        vi.useFakeTimers();
      });

      afterEach(() => {
        rmSync(root, { recursive: true, force: true });
      });

      const uriOf = (relativePath: string) => URI.file(join(root, relativePath)).toString();

      it('indexes the components of a folder created, moved or renamed in the workspace, then validates the open templates', async () => {
        const { server } = setup(template(), TextDocument.create(COMPONENT_URI, 'typescript', 1, ''));
        vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf('<b>{ title }</b>'));
        server.onInitialize({ workspaceFolders: [{ uri: URI.file(root).toString(), name: 'root' }] } as never);

        await server.onDidChangeWatchedFiles({ changes: [{ uri: uriOf('src/cards'), type: FileChangeType.Created }] });
        await vi.runAllTimersAsync();

        expect(registry.indexFolder).toHaveBeenCalledExactlyOnceWith(pathOf(uriOf('src/cards')));
        expect(analyzeTemplate).toHaveBeenCalledOnce();
        expect(getComponentDiagnostics).toHaveBeenCalledOnce();
      });

      it.each(['.git/refs', 'node_modules/@acme/lib/src', 'dist/app.js', 'dist/app', 'src/readme.md', 'src/missing'])('leaves out %s, which the index doesn\'t cover or is no folder', async path => {
        const { server } = setup(template());
        server.onInitialize({ workspaceFolders: [{ uri: URI.file(root).toString(), name: 'root' }] } as never);

        await server.onDidChangeWatchedFiles({ changes: [{ uri: uriOf(path), type: FileChangeType.Created }, { uri: uriOf(path), type: FileChangeType.Changed }] });
        await vi.runAllTimersAsync();

        expect(registry.indexFolder).not.toHaveBeenCalled();
        expect(analyzeTemplate).not.toHaveBeenCalled();
      });

      it.each(['node_modules', 'node_modules/lib', 'node_modules/@acme', 'node_modules/@acme/lib', 'src/helpers.js', 'src/helpers.mts', 'src/data.json'])('checks the open templates again when %s is created, whose modules they may import, indexing nothing of it', async path => {
        const { server } = setup(template());
        vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf('<b>{ title }</b>'));
        server.onInitialize({ workspaceFolders: [{ uri: URI.file(root).toString(), name: 'root' }] } as never);

        await server.onDidChangeWatchedFiles({ changes: [{ uri: uriOf(path), type: FileChangeType.Created }] });
        await vi.runAllTimersAsync();

        expect(registry.indexFolder).not.toHaveBeenCalled();
        expect(resolveModulesAgain).toHaveBeenCalledOnce();
        expect(analyzeTemplate).toHaveBeenCalledOnce();
      });

      it('checks the open templates again when a link to a folder is created, searching nothing of what it leads to', async () => {
        symlinkSync(join(root, 'src/cards'), join(root, 'src/linked'), 'junction');
        const { server } = setup(template());
        vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf('<b>{ title }</b>'));
        server.onInitialize({ workspaceFolders: [{ uri: URI.file(root).toString(), name: 'root' }] } as never);

        await server.onDidChangeWatchedFiles({ changes: [{ uri: uriOf('src/linked'), type: FileChangeType.Created }] });
        await vi.runAllTimersAsync();

        expect(registry.indexFolder).not.toHaveBeenCalled();
        expect(analyzeTemplate).toHaveBeenCalledOnce();
      });

      it.each(['node_modules/lib/index.js', 'dist/index.d.mts'])('checks again only the templates importing %s, which the index doesn\'t cover, when it changes', async path => {
        const { server } = setup(template());
        vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf('<b>{ title }</b>', [normalizeFileName(pathOf(uriOf(path)))]));
        server.onInitialize({ workspaceFolders: [{ uri: URI.file(root).toString(), name: 'root' }] } as never);

        await server.onDidChangeWatchedFiles({ changes: [{ uri: uriOf(path), type: FileChangeType.Changed }] });
        await vi.runAllTimersAsync();
        expect(analyzeTemplate).not.toHaveBeenCalled();

        await server.validate(TEMPLATE_URI);
        await server.onDidChangeWatchedFiles({ changes: [{ uri: uriOf(path), type: FileChangeType.Changed }] });
        await vi.runAllTimersAsync();
        expect(invalidateTemplateMetadata).toHaveBeenCalledWith(pathOf(uriOf(path)));
        expect(analyzeTemplate).toHaveBeenCalledTimes(2);
      });

      it('removes the components of a folder deleted, moved or renamed, validating the open templates if it held some, or was in the workspace, where it may have held modules', async () => {
        const { server } = setup(template());
        server.onInitialize({ workspaceFolders: [{ uri: URI.file(root).toString(), name: 'root' }] } as never);
        vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf('<b>{ title }</b>'));
        registry.removeFolder.mockReturnValueOnce(false).mockReturnValueOnce(true).mockReturnValueOnce(false);

        await server.onDidChangeWatchedFiles({ changes: [{ uri: uriOf('dist/app'), type: FileChangeType.Deleted }] });
        await vi.runAllTimersAsync();
        expect(analyzeTemplate).not.toHaveBeenCalled();

        await server.onDidChangeWatchedFiles({ changes: [{ uri: uriOf('dist/cards'), type: FileChangeType.Deleted }] });
        await vi.runAllTimersAsync();
        expect(registry.removeFolder).toHaveBeenLastCalledWith(pathOf(uriOf('dist/cards')));
        expect(analyzeTemplate).toHaveBeenCalledOnce();

        await server.onDidChangeWatchedFiles({ changes: [{ uri: uriOf('src/models.v1'), type: FileChangeType.Deleted }] });
        await vi.runAllTimersAsync();
        expect(analyzeTemplate).toHaveBeenCalledTimes(2);
      });
    });

    it('validates every open template again when a xaendar.json changes', async () => {
      const { server } = setup(template(), TextDocument.create(COMPONENT_URI, 'typescript', 1, ''));
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf('<b>{ title }</b>'));

      await server.onDidChangeWatchedFiles({ changes: [{ uri: 'file:///xaendar.json', type: FileChangeType.Changed }] });
      await vi.runAllTimersAsync();

      expect(analyzeTemplate).toHaveBeenCalledTimes(1);
      expect(analyzeTemplate).toHaveBeenCalledWith(pathOf(TEMPLATE_URI), '<b>{ title }</b>', expect.anything(), undefined);
      expect(getComponentDiagnostics).toHaveBeenCalledExactlyOnceWith(pathOf(COMPONENT_URI), '', undefined, expect.any(Function));
      expect(invalidateTemplateMetadata).not.toHaveBeenCalled();
    });
  });

  describe('the diagnostics of a component file', () => {
    const component = (text = '@WebComponent({})', version = 1) => TextDocument.create(COMPONENT_URI, 'typescript', version, text);

    it('publishes the problems of its decorators, as errors of the server, after the user stops typing', async () => {
      const document = component();
      const { server, connection } = setup(document);
      vi.mocked(getComponentDiagnostics).mockResolvedValue([{ span: { start: 1, end: 13 }, message: 'wrong' }, { span: { start: 1, end: 2 }, message: 'reflected', warning: true }]);

      await server.onDidChangeContent(document);
      expect(getComponentDiagnostics).not.toHaveBeenCalled();
      await vi.runAllTimersAsync();

      expect(getComponentDiagnostics).toHaveBeenCalledExactlyOnceWith(pathOf(COMPONENT_URI), '@WebComponent({})', undefined, expect.any(Function));
      expect(connection.sendDiagnostics).toHaveBeenCalledExactlyOnceWith({
        uri: COMPONENT_URI,
        version: 1,
        diagnostics: [{ range: { start: { line: 0, character: 1 }, end: { line: 0, character: 13 } }, message: 'wrong', severity: DiagnosticSeverity.Error, source: 'xaendar' }, { range: { start: { line: 0, character: 1 }, end: { line: 0, character: 2 } }, message: 'reflected', severity: DiagnosticSeverity.Warning, source: 'xaendar' }]
      });
    });

    it('keeps them while the editor asks the hover, the semantic tokens and the completions of the file', async () => {
      const document = component();
      const { server, connection } = setup(document);
      vi.mocked(getComponentDiagnostics).mockResolvedValue([{ span: { start: 1, end: 13 }, message: 'wrong' }]);
      const textDocument = { uri: COMPONENT_URI };
      const position = { line: 0, character: 1 };

      await server.onDidChangeContent(document);
      await server.onHover({ textDocument, position });
      await server.onSemanticTokens({ textDocument });
      await server.onCompletion({ textDocument, position });
      await vi.runAllTimersAsync();

      expect(analyzeTemplate).not.toHaveBeenCalled();
      expect(connection.sendDiagnostics).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ uri: COMPONENT_URI, diagnostics: [expect.objectContaining({ message: 'wrong' })] }));
    });

    it('clears them when the file is closed, cancelling the pending validation', async () => {
      const document = component();
      const { server, connection, openDocuments } = setup(document);
      await server.onDidChangeContent(document);

      openDocuments.delete(COMPONENT_URI);
      await server.onDidClose(document);
      await vi.runAllTimersAsync();

      expect(getComponentDiagnostics).not.toHaveBeenCalled();
      expect(connection.sendDiagnostics).toHaveBeenCalledExactlyOnceWith({ uri: COMPONENT_URI, diagnostics: [] });
    });

    it('clears them when the file is not open anymore', async () => {
      const { server, connection } = setup();

      await server.validateComponent(COMPONENT_URI);

      expect(connection.sendDiagnostics).toHaveBeenCalledExactlyOnceWith({ uri: COMPONENT_URI, diagnostics: [] });
    });

    it.each(['file:///src/app.xd.component.html', 'file:///src/app.css', 'file:///src/app.scss', 'file:///src/app.pcss'])('checks them again when %s changes on disk, leaving the TypeScript state alone', async uri => {
      const { server } = setup(template(), component());

      await server.onDidChangeWatchedFiles({ changes: [{ uri, type: FileChangeType.Created }] });
      await vi.runAllTimersAsync();

      expect(getComponentDiagnostics).toHaveBeenCalledOnce();
      expect(registry.remove).not.toHaveBeenCalled();
      expect(invalidateTemplateMetadata).not.toHaveBeenCalled();
    });

    it('checks them again when another TypeScript file changes, which can declare the same selector', async () => {
      const { server } = setup(component());

      await server.onDidChangeWatchedFiles({ changes: [{ uri: 'file:///src/other.xd.component.ts', type: FileChangeType.Changed }] });
      await vi.runAllTimersAsync();

      expect(getComponentDiagnostics).toHaveBeenCalledOnce();
    });
  });

  describe('onDefinition', () => {
    it('locates the definitions in the template itself, in the open documents or in the files on disk', async () => {
      const document = template('<b>{ title }</b>');
      const component = TextDocument.create(COMPONENT_URI, 'typescript', 1, 'class App {\n  title = 1;\n}');
      const { server } = setup(document, component);
      const result = analysisOf(document.getText());
      vi.mocked(analyzeTemplate).mockResolvedValue(result);
      vi.mocked(getTemplateDefinition).mockReturnValue([
        { fileName: pathOf(COMPONENT_URI), span: { start: 14, end: 19 }, origin: { start: 6, end: 11 } },
        { fileName: pathOf('file:///src/missing.ts'), span: { start: 0, end: 0 } }
      ]);

      const locations = await server.onDefinition({ textDocument: { uri: TEMPLATE_URI }, position: { line: 0, character: 6 } });

      expect(getTemplateDefinition).toHaveBeenCalledWith(result.analysis, 6, expect.any(Function));
      expect(locations).toEqual([
        { targetUri: COMPONENT_URI, targetRange: { start: { line: 1, character: 2 }, end: { line: 1, character: 7 } }, targetSelectionRange: { start: { line: 1, character: 2 }, end: { line: 1, character: 7 } }, originSelectionRange: { start: { line: 0, character: 6 }, end: { line: 0, character: 11 } } },
        { targetUri: 'file:///src/missing.ts', targetRange: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } }, targetSelectionRange: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } } }
      ]);
      // The analysis of the current version of the template is reused
      await server.onDefinition({ textDocument: { uri: TEMPLATE_URI }, position: { line: 0, character: 6 } });
      expect(analyzeTemplate).toHaveBeenCalledTimes(1);
    });

    it('finds nothing in a document that is not open, or in a template never compiled', async () => {
      const { server } = setup(template());
      vi.mocked(analyzeTemplate).mockResolvedValue({ analysis: undefined, error: new Error('boom'), ast: undefined });

      expect(await server.onDefinition({ textDocument: { uri: 'file:///closed.html' }, position: { line: 0, character: 0 } })).toEqual([]);
      expect(await server.onDefinition({ textDocument: { uri: TEMPLATE_URI }, position: { line: 0, character: 0 } })).toEqual([]);
    });

    it('locates the template and the style a @WebComponent of a component file leads to', async () => {
      const component = TextDocument.create(COMPONENT_URI, 'typescript', 1, 'import x;\n@WebComponent({})');
      const { server } = setup(template(), component);
      vi.mocked(getComponentDefinition).mockResolvedValue([
        { fileName: pathOf(TEMPLATE_URI), span: { start: 0, end: 0 } },
        { fileName: pathOf('file:///src/app.css'), span: { start: 0, end: 0 } }
      ]);

      const locations = await server.onDefinition({ textDocument: { uri: COMPONENT_URI }, position: { line: 1, character: 3 } });

      expect(getComponentDefinition).toHaveBeenCalledWith(pathOf(COMPONENT_URI), component.getText(), 13);
      expect(locations.map(({ targetUri }) => targetUri)).toEqual([TEMPLATE_URI, 'file:///src/app.css']);
      expect(analyzeTemplate).not.toHaveBeenCalled();
    });
  });

  describe('onHover', () => {
    it('shows the documentation of the symbol under the cursor, as markdown on the span it refers to', async () => {
      const contents = '```ts\nclass MyEl\n```\n\nA component.';
      const document = template('<my-el value="a"></my-el>');
      const { server } = setup(document);
      const result = analysisOf(document.getText());
      vi.mocked(analyzeTemplate).mockResolvedValue(result);
      vi.mocked(getTemplateHover).mockReturnValue({ contents, span: { start: 1, end: 6 } });

      expect(await server.onHover({ textDocument: { uri: TEMPLATE_URI }, position: { line: 0, character: 3 } })).toEqual({
        contents: { kind: 'markdown', value: contents },
        range: { start: { line: 0, character: 1 }, end: { line: 0, character: 6 } }
      });
      expect(getTemplateHover).toHaveBeenCalledWith(result.analysis, 3, expect.any(Function));
    });

    it('shows nothing where there is nothing to show, in a template that doesn\'t compile, or in a document that is not open', async () => {
      const { server } = setup(template('<my-el'));
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf('<my-el></my-el>'));

      expect(await server.onHover({ textDocument: { uri: TEMPLATE_URI }, position: { line: 0, character: 3 } })).toBeNull();
      expect(await server.onHover({ textDocument: { uri: 'file:///closed.html' }, position: { line: 0, character: 3 } })).toBeNull();
      expect(getTemplateHover).not.toHaveBeenCalled();
    });

    it('shows nothing when there is no hover at the position', async () => {
      const document = template('<b></b>');
      const { server } = setup(document);
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf(document.getText()));
      vi.mocked(getTemplateHover).mockReturnValue(undefined);

      expect(await server.onHover({ textDocument: { uri: TEMPLATE_URI }, position: { line: 0, character: 0 } })).toBeNull();
    });
  });

  describe('onSemanticTokens', () => {
    it('encodes the semantic tokens of the template', async () => {
      const document = template('<my-el value="a">\n  { item }</my-el>');
      const { server } = setup(document);
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf(document.getText()));
      vi.mocked(getTemplateSemanticTokens).mockReturnValue([
        { span: { start: 7, end: 12 }, type: 'property', modifiers: [] },
        { span: { start: 22, end: 26 }, type: 'variable', modifiers: ['readonly'] }
      ]);

      expect((await server.onSemanticTokens({ textDocument: { uri: TEMPLATE_URI } })).data).toEqual([0, 7, 5, 0, 0, 1, 4, 4, 3, 1]);
    });

    it('returns no tokens for a template that doesn\'t compile, or is not open', async () => {
      const document = template('<my-el');
      const { server } = setup(document);
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf('<my-el></my-el>'));

      expect((await server.onSemanticTokens({ textDocument: { uri: TEMPLATE_URI } })).data).toEqual([]);
      expect((await server.onSemanticTokens({ textDocument: { uri: 'file:///closed.html' } })).data).toEqual([]);
      expect(getTemplateSemanticTokens).not.toHaveBeenCalled();
    });

    describe('for a client that asks for them again when told', () => {
      const params = { textDocument: { uri: TEMPLATE_URI } };
      const token = (type: 'property' | 'variable') => [{ span: { start: 0, end: 2 }, type, modifiers: [] }];
      const open = (refreshSupport = true) => {
        const document = template();
        vi.mocked(analyzeTemplate).mockImplementation(async (_, source) => analysisOf(source));
        vi.mocked(getTemplateSemanticTokens).mockReturnValue(token('property'));
        const { server, connection, openDocuments } = setup(document);
        server.onInitialize({ workspaceFolders: null, capabilities: { workspace: { semanticTokens: { refreshSupport } } } } as never);
        return { server, document, openDocuments, connection, refresh: connection.languages.semanticTokens.refresh };
      };

      it('tells it when the components of the template are found after it asked', async () => {
        const { server, refresh } = open();
        registry.resolve.mockReturnValue(undefined);
        expect((await server.onSemanticTokens(params)).data).toEqual([]);

        registry.resolve.mockReturnValue(components);
        await server.onInitialized();
        await vi.runAllTimersAsync();

        expect(refresh).toHaveBeenCalledOnce();
        expect((await server.onSemanticTokens(params)).data).not.toEqual([]);
        await server.validate(TEMPLATE_URI);
        expect(refresh).toHaveBeenCalledOnce();
      });

      it('tells it when another file changes them, once until it asks again', async () => {
        const { server, refresh } = open();
        await server.onSemanticTokens(params);
        await server.validate(TEMPLATE_URI);
        expect(refresh).not.toHaveBeenCalled();

        vi.mocked(getTemplateSemanticTokens).mockReturnValue(token('variable'));
        await server.validate(TEMPLATE_URI);
        await server.validate(TEMPLATE_URI);
        expect(refresh).toHaveBeenCalledOnce();
      });

      it('tells it when the last component of the template is gone, whose analysis answers no more', async () => {
        const { server, refresh } = open();
        expect((await server.onSemanticTokens(params)).data).not.toEqual([]);

        registry.resolve.mockReturnValue(undefined);
        await server.validate(TEMPLATE_URI);

        expect(refresh).toHaveBeenCalledOnce();
        expect((await server.onSemanticTokens(params)).data).toEqual([]);
      });

      it('leaves it to ask by itself after a change of the text, and forgets a template closed', async () => {
        const { server, document, openDocuments, refresh } = open();
        await server.onSemanticTokens(params);
        vi.mocked(getTemplateSemanticTokens).mockReturnValue(token('variable'));
        openDocuments.set(TEMPLATE_URI, template('<i></i>', 2));
        await server.validate(TEMPLATE_URI);

        openDocuments.set(TEMPLATE_URI, document);
        await server.onDidClose(document);
        await server.validate(TEMPLATE_URI);
        expect(refresh).not.toHaveBeenCalled();
      });

      it('keeps nothing of a template closed while it asks, nor for a client that cannot be told', async () => {
        const { server, document, openDocuments, refresh } = open();
        const asked = server.onSemanticTokens(params);
        openDocuments.delete(TEMPLATE_URI);
        await asked;
        openDocuments.set(TEMPLATE_URI, document);

        const other = open(false);
        await other.server.onSemanticTokens(params);
        vi.mocked(getTemplateSemanticTokens).mockReturnValue(token('variable'));
        await server.validate(TEMPLATE_URI);
        await other.server.validate(TEMPLATE_URI);

        expect(refresh).not.toHaveBeenCalled();
        expect(other.refresh).not.toHaveBeenCalled();
      });

      it('logs the error of a client refusing', async () => {
        const { server, connection, refresh } = open();
        refresh.mockRejectedValueOnce(new Error('refused'));
        await server.onSemanticTokens(params);
        vi.mocked(getTemplateSemanticTokens).mockReturnValue(token('variable'));
        await server.validate(TEMPLATE_URI);
        await vi.runAllTimersAsync();

        expect(connection.console.error).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('refused'));
      });
    });
  });

  describe('onDocumentFormatting', () => {
    const request = (insertSpaces = true, tabSize = 2) => ({ textDocument: { uri: TEMPLATE_URI }, options: { insertSpaces, tabSize } });
    const formatting = { span: { start: 0, end: 8 }, newText: '<p>\n</p>\n' };

    it('replaces the template with the formatted one, indented like the editor', async () => {
      const { server } = setup(template('<p></p>'));
      vi.mocked(getTemplateFormatting).mockReturnValue(formatting);

      const edits = await server.onDocumentFormatting(request(true, 4));

      expect(getTemplateFormatting).toHaveBeenCalledWith('<p></p>', { indent: '    ', indentWidth: 4, printWidth: 120 }, undefined);
      expect(edits).toEqual([{ range: { start: { line: 0, character: 0 }, end: { line: 0, character: 7 } }, newText: '<p>\n</p>\n' }]);
    });

    it('indents with a tab when the editor does', async () => {
      const { server } = setup(template('<p></p>'));

      await server.onDocumentFormatting(request(false, 4));

      expect(getTemplateFormatting).toHaveBeenCalledWith('<p></p>', { indent: '\t', indentWidth: 4, printWidth: 120 }, undefined);
    });

    it('reads the width of the lines from the settings of the client', async () => {
      const { server, connection } = setup(template('<p></p>'));
      server.onInitialize({ workspaceFolders: null, capabilities: { workspace: { configuration: true } } } as never);
      connection.workspace.getConfiguration.mockResolvedValue({ printWidth: 80 });

      await server.onDocumentFormatting(request());

      expect(connection.workspace.getConfiguration).toHaveBeenCalledWith({ scopeUri: TEMPLATE_URI, section: 'xaendar.format' });
      expect(getTemplateFormatting).toHaveBeenCalledWith('<p></p>', expect.objectContaining({ printWidth: 80 }), undefined);
    });

    it.each([
      ['no setting', null],
      ['a width that is not a number', { printWidth: '80' }],
      ['a width that is too narrow', { printWidth: 10 }]
    ])('uses the default width for %s', async (_name, settings) => {
      const { server, connection } = setup(template('<p></p>'));
      server.onInitialize({ workspaceFolders: null, capabilities: { workspace: { configuration: true } } } as never);
      connection.workspace.getConfiguration.mockResolvedValue(settings);

      await server.onDocumentFormatting(request());

      expect(getTemplateFormatting).toHaveBeenCalledWith('<p></p>', expect.objectContaining({ printWidth: 120 }), undefined);
    });

    it('does not ask for the settings when the client cannot give them', async () => {
      const { server, connection } = setup(template('<p></p>'));

      await server.onDocumentFormatting(request());

      expect(connection.workspace.getConfiguration).not.toHaveBeenCalled();
    });

    it('returns no edits for a template that is already formatted or cannot be read, a document that is not a template, or not open', async () => {
      const component = TextDocument.create(COMPONENT_URI, 'typescript', 1, 'export class App {}');
      const { server } = setup(template('<p></p>'), component);

      expect(await server.onDocumentFormatting(request())).toEqual([]);
      expect(await server.onDocumentFormatting({ ...request(), textDocument: { uri: COMPONENT_URI } })).toEqual([]);
      expect(await server.onDocumentFormatting({ ...request(), textDocument: { uri: 'file:///closed.xd.component.html' } })).toEqual([]);
      expect(getTemplateFormatting).toHaveBeenCalledTimes(1);
    });
  });

  describe('onCodeAction', () => {
    const source = '@import { A, B } from \'./a\';\n<a-b></a-b>';
    const request = (only?: string[], character = 13) => ({ textDocument: { uri: TEMPLATE_URI }, range: { start: { line: 0, character }, end: { line: 0, character } }, context: { diagnostics: [], only } });
    const change = { span: { start: 10, end: 15 }, newText: ' A ' };
    const edit = { changes: { [TEMPLATE_URI]: [{ range: { start: { line: 0, character: 10 }, end: { line: 0, character: 15 } }, newText: ' A ' }] } };

    it('proposes to remove the unused import under the cursor, and to organize the imports', async () => {
      const document = template(source);
      const { server } = setup(document);
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf(source));
      vi.mocked(findUnusedImports).mockReturnValue([{ span: { start: 13, end: 14 }, name: 'B', key: './a|B' }]);
      vi.mocked(removeTemplateImport).mockReturnValue(change);
      vi.mocked(organizeTemplateImports).mockReturnValue(change);

      const actions = await server.onCodeAction(request());

      expect(removeTemplateImport).toHaveBeenCalledWith(source, { span: { start: 13, end: 14 }, name: 'B', key: './a|B' });
      expect(organizeTemplateImports).toHaveBeenCalledWith(source, expect.objectContaining({ source }));
      expect(actions).toEqual([
        { title: 'Remove unused import \'B\'', kind: 'quickfix', isPreferred: true, edit },
        { title: 'Organize imports', kind: 'source.organizeImports', edit }
      ]);
    });

    it('proposes to remove an unused import only where the cursor is on it', async () => {
      const { server } = setup(template(source));
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf(source));
      vi.mocked(findUnusedImports).mockReturnValue([{ span: { start: 13, end: 14 }, name: 'B', key: './a|B' }]);
      vi.mocked(removeTemplateImport).mockReturnValue(change);

      expect(await server.onCodeAction(request(undefined, 0))).toEqual([]);
      expect(removeTemplateImport).not.toHaveBeenCalled();
    });

    it('proposes only the kind of action asked for', async () => {
      const { server } = setup(template(source));
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf(source));
      vi.mocked(findUnusedImports).mockReturnValue([{ span: { start: 13, end: 14 }, name: 'B', key: './a|B' }]);
      vi.mocked(removeTemplateImport).mockReturnValue(change);
      vi.mocked(organizeTemplateImports).mockReturnValue(change);

      expect((await server.onCodeAction(request(['source.organizeImports']))).map(({ kind }) => kind)).toEqual(['source.organizeImports']);
      expect((await server.onCodeAction(request(['source']))).map(({ kind }) => kind)).toEqual(['source.organizeImports']);
      expect((await server.onCodeAction(request(['quickfix']))).map(({ kind }) => kind)).toEqual(['quickfix']);
      expect(await server.onCodeAction(request(['refactor']))).toEqual([]);
    });

    it('does not remove anything when the analysis is not the one of the current text, and only proposes to organize', async () => {
      const { server } = setup(template(source));
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf('<b></b>'));
      vi.mocked(organizeTemplateImports).mockReturnValue(change);

      const actions = await server.onCodeAction(request());

      expect(findUnusedImports).not.toHaveBeenCalled();
      expect(actions.map(({ kind }) => kind)).toEqual(['source.organizeImports']);
    });

    it('proposes nothing when the imports are organized, for a document that is not open, or not a template', async () => {
      const component = TextDocument.create(COMPONENT_URI, 'typescript', 1, 'export class App {}');
      const { server } = setup(template(source), component);
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf(source));

      expect(await server.onCodeAction(request())).toEqual([]);
      expect(await server.onCodeAction({ ...request(), textDocument: { uri: COMPONENT_URI } })).toEqual([]);
      expect(await server.onCodeAction({ ...request(), textDocument: { uri: 'file:///closed.xd.component.html' } })).toEqual([]);
    });
  });

  describe('onCompletion', () => {
    it('proposes the completions of the expression under the cursor', async () => {
      const document = template('<b>{ ti }</b>');
      const { server } = setup(document);
      const result = analysisOf(document.getText());
      vi.mocked(analyzeTemplate).mockResolvedValue(result);
      vi.mocked(getTemplateCompletions).mockReturnValue([{ name: 'title', kind: 'property' as never, sortText: '11' }]);

      expect(await server.onCompletion({ textDocument: { uri: TEMPLATE_URI }, position: { line: 0, character: 7 } })).toEqual([{ label: 'title', kind: CompletionItemKind.Field, sortText: '11' }]);
      expect(getTemplateCompletions).toHaveBeenCalledWith(result.analysis, 7);
    });

    it('forgets what a completion analyzed of a template closed meanwhile, proposing nothing', async () => {
      const { server, openDocuments } = setup(template('<b>{ ti }</b>'));
      vi.mocked(getTemplateExpressionCompletions).mockImplementation(async () => {
        openDocuments.delete(TEMPLATE_URI);
        return [{ name: 'title', kind: 'property' as never, sortText: '11' }];
      });

      expect(await server.onCompletion({ textDocument: { uri: TEMPLATE_URI }, position: { line: 0, character: 7 } })).toEqual([]);
      expect(removeTemplateAnalysis).toHaveBeenCalledExactlyOnceWith(pathOf(TEMPLATE_URI));
    });

    it('proposes the keys of a key event after its dot', async () => {
      const { server } = setup(template('<input (keydown.'));

      const items = await server.onCompletion({ textDocument: { uri: TEMPLATE_URI }, position: { line: 0, character: 16 }, context: { triggerKind: 2, triggerCharacter: '.' } });

      expect(items.map(({ label }) => label)).toEqual(expect.arrayContaining(['enter', 'escape', 'shift', 'code']));
      expect(analyzeTemplate).not.toHaveBeenCalled();
    });

    it('proposes nothing in an expression of a template that doesn\'t compile, or after the ( of a call', async () => {
      const { server } = setup(template('<b>{ ti '));
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf('<b>{ ti }</b>'));

      expect(await server.onCompletion({ textDocument: { uri: TEMPLATE_URI }, position: { line: 0, character: 7 } })).toEqual([]);

      const call = template('<b>{ f( }</b>', 2);
      const { server: callServer } = setup(call);
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf(call.getText()));

      expect(await callServer.onCompletion({ textDocument: { uri: TEMPLATE_URI }, position: { line: 0, character: 7 }, context: { triggerKind: 2, triggerCharacter: '(' } })).toEqual([]);
      expect(getTemplateCompletions).not.toHaveBeenCalled();
    });

    it('proposes the blocks that can be written after a @ as snippets, suggesting again in their condition once inserted', async () => {
      const document = template('<p></p>\n@');
      const { server } = setup(document);
      const replacementSpan = { start: 8, end: 9 };
      vi.mocked(getTemplateKeywordCompletions).mockReturnValue([
        { name: '@if', kind: 'keyword' as never, sortText: '0', replacementSpan, snippet: '@if ($1) {\n\t$0\n}', retrigger: true },
        { name: '@else', kind: 'keyword' as never, sortText: '1', replacementSpan, snippet: '@else {\n\t$0\n}', retrigger: false }
      ]);

      const items = await server.onCompletion({ textDocument: { uri: TEMPLATE_URI }, position: { line: 1, character: 1 }, context: { triggerKind: 2, triggerCharacter: '@' } });

      expect(getTemplateKeywordCompletions).toHaveBeenCalledWith(pathOf(TEMPLATE_URI), document.getText(), 9, undefined);
      const range = { start: { line: 1, character: 0 }, end: { line: 1, character: 1 } };
      expect(items).toEqual([{
        label: '@if',
        kind: CompletionItemKind.Keyword,
        sortText: '0',
        textEdit: { range, newText: '@if ($1) {\n\t$0\n}' },
        insertTextFormat: InsertTextFormat.Snippet,
        command: { title: 'Suggest', command: 'editor.action.triggerSuggest' }
      }, {
        label: '@else',
        kind: CompletionItemKind.Keyword,
        sortText: '1',
        textEdit: { range, newText: '@else {\n\t$0\n}' },
        insertTextFormat: InsertTextFormat.Snippet
      }]);
      expect(getTemplateExpressionCompletions).not.toHaveBeenCalled();
    });

    it('proposes the variables of the template and the members of the component in an expression, also while the template doesn\'t compile', async () => {
      const document = template('<b (click)="pick($e">x</b>');
      const { server } = setup(document);
      vi.mocked(getTemplateExpressionCompletions).mockResolvedValue([{ name: '$event', kind: 'let' as never, sortText: '0', replacementSpan: { start: 17, end: 19 } }]);

      const items = await server.onCompletion({ textDocument: { uri: TEMPLATE_URI }, position: { line: 0, character: 19 }, context: { triggerKind: 2, triggerCharacter: '(' } });

      expect(getTemplateExpressionCompletions).toHaveBeenCalledWith(pathOf(TEMPLATE_URI), document.getText(), 19, components, '(', undefined);
      expect(items).toEqual([{ label: '$event', kind: CompletionItemKind.Variable, sortText: '0', textEdit: { range: { start: { line: 0, character: 17 }, end: { line: 0, character: 19 } }, newText: '$event' } }]);
      expect(analyzeTemplate).not.toHaveBeenCalled();
    });

    it('leaves the expressions of a template no component uses to TypeScript', async () => {
      const { server } = setup(template('<b>{ ti }</b>'));
      registry.resolve.mockReturnValue(undefined);

      expect(await server.onCompletion({ textDocument: { uri: TEMPLATE_URI }, position: { line: 0, character: 7 } })).toEqual([]);
      expect(getTemplateExpressionCompletions).not.toHaveBeenCalled();
    });

    it('proposes the imported components and directives on a selector, also while the template doesn\'t compile', async () => {
      const document = template('@import { MyEl } from \'./my-el\';\n<my');
      const { server } = setup(document);
      vi.mocked(getTemplateSelectorCompletions).mockResolvedValue([{ name: 'my-el', kind: 'component', sortText: '0', replacementSpan: { start: 34, end: 36 } }]);

      const items = await server.onCompletion({ textDocument: { uri: TEMPLATE_URI }, position: { line: 1, character: 3 } });

      expect(getTemplateSelectorCompletions).toHaveBeenCalledWith(pathOf(TEMPLATE_URI), document.getText(), 36, undefined);
      expect(items).toEqual([{ label: 'my-el', kind: CompletionItemKind.Class, sortText: '0', textEdit: { range: { start: { line: 1, character: 1 }, end: { line: 1, character: 3 } }, newText: 'my-el' } }]);
      expect(analyzeTemplate).not.toHaveBeenCalled();
    });

    it('adds the import of a component not imported yet to the completion item', async () => {
      const document = template('<my');
      const { server } = setup(document);
      vi.mocked(getTemplateSelectorCompletions).mockResolvedValue([{
        name: 'my-el',
        kind: 'component',
        detail: 'MyEl - ./my-el',
        sortText: '1',
        replacementSpan: { start: 1, end: 3 },
        additionalEdits: [{ span: { start: 0, end: 0 }, newText: '@import { MyEl } from \'./my-el\';\n' }]
      }]);

      const [item] = await server.onCompletion({ textDocument: { uri: TEMPLATE_URI }, position: { line: 0, character: 3 } });

      expect(item.additionalTextEdits).toEqual([{ range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } }, newText: '@import { MyEl } from \'./my-el\';\n' }]);
      expect(item.detail).toBe('MyEl - ./my-el');
    });

    it('proposes the components and directives of a module between the braces of an @import, with their selector', async () => {
      const document = template('@import {  } from \'./my-el\';');
      const { server } = setup(document);
      vi.mocked(getTemplateImportCompletions).mockResolvedValue([{ name: 'MyEl', kind: 'component', detail: 'my-el', sortText: '0', replacementSpan: { start: 10, end: 10 } }]);

      const items = await server.onCompletion({ textDocument: { uri: TEMPLATE_URI }, position: { line: 0, character: 10 } });

      expect(getTemplateImportCompletions).toHaveBeenCalledWith(pathOf(TEMPLATE_URI), document.getText(), 10);
      expect(items).toEqual([{ label: 'MyEl', kind: CompletionItemKind.Class, detail: 'my-el', sortText: '0', textEdit: { range: { start: { line: 0, character: 10 }, end: { line: 0, character: 10 } }, newText: 'MyEl' } }]);
      expect(getTemplateSelectorCompletions).not.toHaveBeenCalled();
      expect(analyzeTemplate).not.toHaveBeenCalled();
    });

    it('proposes the modules and directories in the path of an @import', async () => {
      const document = template('@import { A } from \'./\';');
      const { server } = setup(document);
      vi.mocked(getTemplateImportPathCompletions).mockReturnValue([{ name: 'ui/', kind: 'directory' as never, sortText: '0', replacementSpan: { start: 22, end: 22 } }]);

      const items = await server.onCompletion({ textDocument: { uri: TEMPLATE_URI }, position: { line: 0, character: 22 } });

      expect(getTemplateImportPathCompletions).toHaveBeenCalledWith(pathOf(TEMPLATE_URI), document.getText(), 22);
      expect(items).toEqual([{ label: 'ui/', kind: CompletionItemKind.Folder, sortText: '0', textEdit: { range: { start: { line: 0, character: 22 }, end: { line: 0, character: 22 } }, newText: 'ui/' } }]);
      expect(getTemplateImportCompletions).not.toHaveBeenCalled();
    });

    it('does not look for selectors in a document that is not a template, or that is not open', async () => {
      const component = TextDocument.create(COMPONENT_URI, 'typescript', 1, '<my');
      const { server } = setup(component);

      expect(await server.onCompletion({ textDocument: { uri: COMPONENT_URI }, position: { line: 0, character: 3 } })).toEqual([]);
      expect(await server.onCompletion({ textDocument: { uri: 'file:///closed.html' }, position: { line: 0, character: 3 } })).toEqual([]);
      expect(getTemplateSelectorCompletions).not.toHaveBeenCalled();
      expect(getTemplateImportCompletions).not.toHaveBeenCalled();
      expect(getTemplateImportPathCompletions).not.toHaveBeenCalled();
    });

    it('proposes the bindings of a component on the name of an attribute, also while the template doesn\'t compile', async () => {
      const document = template('<my-el\n  la');
      const { server } = setup(document);
      vi.mocked(getTemplateSourceBindingCompletions).mockResolvedValue([
        { name: 'label', kind: 'property' as never, sortText: '0', replacementSpan: { start: 9, end: 11 } },
        { name: '(picked)', kind: 'event', sortText: '1', replacementSpan: { start: 9, end: 11 } }
      ]);

      const items = await server.onCompletion({ textDocument: { uri: TEMPLATE_URI }, position: { line: 1, character: 4 } });

      // The template is not analyzed: its imports are read from the source
      expect(getTemplateSourceBindingCompletions).toHaveBeenCalledWith(pathOf(TEMPLATE_URI), document.getText(), 11, undefined, expect.any(Function));
      expect(analyzeTemplate).not.toHaveBeenCalled();
      const range = { start: { line: 1, character: 2 }, end: { line: 1, character: 4 } };
      expect(items).toEqual([
        { label: 'label', kind: CompletionItemKind.Field, sortText: '0', textEdit: { range, newText: 'label' } },
        { label: '(picked)', kind: CompletionItemKind.Event, sortText: '1', textEdit: { range, newText: '(picked)' } }
      ]);
      expect(getTemplateCompletions).not.toHaveBeenCalled();
    });

    it('proposes nothing in a document that is not open, or in a template never compiled', async () => {
      const { server } = setup(template());
      vi.mocked(analyzeTemplate).mockResolvedValue({ analysis: undefined, error: new Error('boom'), ast: undefined });

      expect(await server.onCompletion({ textDocument: { uri: 'file:///closed.html' }, position: { line: 0, character: 0 } })).toEqual([]);
      expect(await server.onCompletion({ textDocument: { uri: TEMPLATE_URI }, position: { line: 0, character: 0 } })).toEqual([]);
    });
  });

  it('cancels the pending validations and disposes the language services on shutdown', async () => {
    const document = template();
    const { server } = setup(document);

    await server.onDidChangeContent(document);
    server.onShutdown();
    await vi.runAllTimersAsync();

    expect(analyzeTemplate).not.toHaveBeenCalled();
    expect(disposeProjectLanguageServices).toHaveBeenCalled();
  });
});

describe('XaendarLanguageServer and the compiler extensions of the projects', () => {
  const extensions = createRegistry([]);

  it('loads the extensions of the project before analyzing a template with them, and reads the template after the load', async () => {
    const document = template('<b>{ title }</b>', 1);
    const { server } = setup(document);
    let finishLoading!: () => void;
    projects.get.mockReturnValue(new Promise(resolve => {
      finishLoading = () => resolve(extensions);
    }));
    vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf('<b>{ item }</b>'));

    const validation = server.validate(TEMPLATE_URI);
    await Promise.resolve();
    expect(analyzeTemplate).not.toHaveBeenCalled();
    // The template changes while the extensions load: the version and the text read afterwards go together
    TextDocument.update(document, [{ text: '<b>{ item }</b>' }], 2);
    finishLoading();
    await validation;

    expect(projects.get).toHaveBeenCalledWith(pathOf(TEMPLATE_URI));
    expect(analyzeTemplate).toHaveBeenCalledExactlyOnceWith(pathOf(TEMPLATE_URI), '<b>{ item }</b>', components, extensions);
  });

  it('gives the registry of the project to the formatting and to every completion of a template', async () => {
    const source = '<b>{ title }</b>';
    const document = template(source);
    const { server } = setup(document);
    projects.get.mockResolvedValue(extensions);
    const request = { textDocument: { uri: TEMPLATE_URI }, position: { line: 0, character: 3 } };
    vi.mocked(getTemplateKeywordCompletions).mockReturnValue(undefined);
    vi.mocked(analyzeTemplate).mockResolvedValue({ analysis: undefined, error: undefined, ast: [] });

    await server.onDocumentFormatting({ textDocument: { uri: TEMPLATE_URI }, options: { tabSize: 2, insertSpaces: true } });
    await server.onCompletion(request);

    expect(getTemplateFormatting).toHaveBeenCalledWith(source, expect.anything(), extensions);
    expect(getTemplateContentTemplateCompletions).toHaveBeenCalledWith(pathOf(TEMPLATE_URI), source, 3, extensions);
    expect(getTemplateSelectorCompletions).toHaveBeenCalledWith(pathOf(TEMPLATE_URI), source, 3, extensions);
    expect(getTemplateKeywordCompletions).toHaveBeenCalledWith(pathOf(TEMPLATE_URI), source, 3, extensions);
    expect(getTemplateTriggerCompletions).toHaveBeenCalledWith(source, 3, extensions);
    expect(getTemplateExportPartsCompletions).toHaveBeenCalledWith(pathOf(TEMPLATE_URI), source, 3, extensions);
    expect(getTemplateStyleCompletions).toHaveBeenCalledWith(source, 3, extensions);
    expect(getTemplateAttributeValueCompletions).toHaveBeenCalledWith(pathOf(TEMPLATE_URI), source, 3, extensions, expect.any(Function));
    expect(getTemplateDirectiveValueCompletions).toHaveBeenCalledWith(pathOf(TEMPLATE_URI), source, 3, extensions, expect.any(Function));
    expect(getTemplateSourceBindingCompletions).toHaveBeenCalledWith(pathOf(TEMPLATE_URI), source, 3, extensions, expect.any(Function));
    expect(getTemplateExpressionCompletions).toHaveBeenCalledWith(pathOf(TEMPLATE_URI), source, 3, components, undefined, extensions);
  });

  it('checks a component file with the extensions of its project', async () => {
    const component = TextDocument.create(COMPONENT_URI, 'typescript', 1, 'class App {}');
    const { server } = setup(component);
    projects.get.mockResolvedValue(extensions);

    await server.validateComponent(COMPONENT_URI);

    expect(projects.get).toHaveBeenCalledExactlyOnceWith(pathOf(COMPONENT_URI));
    expect(getComponentDiagnostics).toHaveBeenCalledExactlyOnceWith(pathOf(COMPONENT_URI), 'class App {}', extensions, expect.any(Function));
  });

  it('loads no extension for the completions of a component file', async () => {
    const component = TextDocument.create(COMPONENT_URI, 'typescript', 1, 'class App {}');
    const { server } = setup(component);

    await server.onCompletion({ textDocument: { uri: COMPONENT_URI }, position: { line: 0, character: 3 } });

    expect(projects.get).not.toHaveBeenCalled();
  });

  it('logs once an error an extension throws from its functions for the editor', async () => {
    const document = template('<b>{ title }</b>');
    const { server, connection } = setup(document);
    const report = (error: unknown) => {
      const { calls } = vi.mocked(getTemplateHover).mock;
      calls[calls.length - 1][2]!(error, '@acme/fake', 'editor.hover');
    };
    vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf(document.getText()));

    await server.onHover({ textDocument: { uri: TEMPLATE_URI }, position: { line: 0, character: 3 } });
    report(new Error('broken'));
    report(new Error('broken'));
    report('plain');
    report(new Error('broken'));

    expect(connection.console.error).toHaveBeenCalledTimes(2);
    expect(connection.console.error).toHaveBeenNthCalledWith(1, expect.stringMatching(/^Xaendar: The compiler extension "@acme\/fake" failed in editor\.hover, which is skipped for the request: Error: broken/));
    expect(connection.console.error).toHaveBeenNthCalledWith(2, expect.stringContaining('request: plain'));
  });

  it('logs the errors an extension throws from its diagnostics and its completions', async () => {
    const source = '<b>{ title }</b>';
    const document = template(source);
    const { server, connection } = setup(document);
    projects.get.mockResolvedValue(extensions);
    vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf(source));

    await server.validate(TEMPLATE_URI);
    vi.mocked(getTemplateDiagnostics).mock.calls[0][1]!(new Error('diagnostics'), '@acme/fake', 'editor.diagnostics');
    await server.onCompletion({ textDocument: { uri: TEMPLATE_URI }, position: { line: 0, character: 3 } });
    vi.mocked(getTemplateAttributeValueCompletions).mock.calls[0][4]!(new Error('attributes'), '@acme/fake', 'editor.attributes');
    vi.mocked(getTemplateSourceBindingCompletions).mock.calls[0][4]!(new Error('attributes'), '@acme/fake', 'editor.attributes');

    expect(connection.console.error).toHaveBeenCalledTimes(2);
    expect(connection.console.error).toHaveBeenNthCalledWith(1, expect.stringContaining('failed in editor.diagnostics'));
    expect(connection.console.error).toHaveBeenNthCalledWith(2, expect.stringContaining('failed in editor.attributes'));
  });

  it('logs again an error once the extensions are loaded again', async () => {
    const document = template('<b>{ title }</b>');
    const { server, connection } = setup(document);
    vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf(document.getText()));
    await server.onSemanticTokens({ textDocument: { uri: TEMPLATE_URI } });
    const [, report] = vi.mocked(getTemplateSemanticTokens).mock.calls[0];

    report!(new Error('broken'), 'a', 'editor.semanticTokens');
    report!(new Error('broken'), 'a', 'editor.semanticTokens');
    await server.onDidChangeWatchedFiles({ changes: [{ uri: 'file:///package.json', type: FileChangeType.Changed }] });
    report!(new Error('broken'), 'a', 'editor.semanticTokens');

    expect(connection.console.error).toHaveBeenCalledTimes(2);
  });

  describe('when a file of a project changes', () => {
    it.each(['file:///work/package.json', 'file:///work/package-lock.json', 'file:///work/pnpm-lock.yaml', 'file:///work/yarn.lock', 'file:///work/bun.lock', 'file:///xaendar.json'])('loads the extensions of the projects again and validates the open files again when %s changes', async uri => {
      const { server } = setup(template(), TextDocument.create(COMPONENT_URI, 'typescript', 1, ''));
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf('<b>{ title }</b>'));
      await server.validate(TEMPLATE_URI);
      vi.mocked(analyzeTemplate).mockClear();
      projects.get.mockClear();

      await server.onDidChangeWatchedFiles({ changes: [{ uri, type: FileChangeType.Changed }] });
      expect(projects.invalidate).toHaveBeenCalledOnce();
      // A package may have been installed, whose modules the open files import
      expect(resolveModulesAgain).toHaveBeenCalledTimes(uri.endsWith('xaendar.json') ? 0 : 1);
      await vi.runAllTimersAsync();

      // The analysis made with the former extensions is not served again
      await server.onHover({ textDocument: { uri: TEMPLATE_URI }, position: { line: 0, character: 3 } });
      expect(analyzeTemplate).toHaveBeenCalledTimes(1);
      expect(projects.get.mock.calls.map(([fileName]) => fileName).sort()).toEqual([pathOf(TEMPLATE_URI), pathOf(COMPONENT_URI)].sort());
      expect(getComponentDiagnostics).toHaveBeenCalledOnce();
      expect(invalidateTemplateMetadata).not.toHaveBeenCalled();
    });

    it('does the same when the module of an extension changes, creating or deleting it too, and nothing else of the template', async () => {
      const { server } = setup(template());
      vi.mocked(analyzeTemplate).mockResolvedValue(analysisOf('<b>{ title }</b>'));
      projects.watches.mockImplementation(fileName => fileName === pathOf('file:///work/tools/extension.js'));

      await server.onDidChangeWatchedFiles({ changes: [{ uri: 'file:///work/other.js', type: FileChangeType.Changed }] });
      expect(projects.invalidate).not.toHaveBeenCalled();

      await server.onDidChangeWatchedFiles({ changes: [{ uri: 'file:///work/tools/extension.js', type: FileChangeType.Created }, { uri: 'file:///work/tools/extension.js', type: FileChangeType.Deleted }] });
      await vi.runAllTimersAsync();

      expect(projects.invalidate).toHaveBeenCalledTimes(2);
      expect(analyzeTemplate).toHaveBeenCalledTimes(1);
    });
  });

  describe('what the projects tell the server', () => {
    const watchingClient = { workspaceFolders: null, capabilities: { workspace: { didChangeWatchedFiles: { dynamicRegistration: true, relativePatternSupport: true } } } } as never;

    it('logs the extensions that cannot be loaded and the warnings of their load', () => {
      const { connection } = setup();
      projects.handlers.error(new Error('no extension'));
      projects.handlers.warn('Xaendar: the new code of shout is loaded');

      expect(connection.console.error).toHaveBeenCalledWith(expect.stringMatching(/^Xaendar: Error: no extension/));
      expect(connection.console.warn).toHaveBeenCalledWith('Xaendar: the new code of shout is loaded');
    });

    it('asks the client to watch the modules of the extensions once, by the folder holding them and their name', async () => {
      const { server, connection } = setup();
      server.onInitialize(watchingClient);

      projects.handlers.watch(['/work/tools/extension.js']);
      projects.handlers.watch(['/work/tools/extension.js', '/work/node_modules/@acme/i18n/compiler.js']);
      projects.handlers.watch(['/work/tools/extension.js']);
      await vi.runAllTimersAsync();

      expect(connection.client.register).toHaveBeenCalledTimes(2);
      expect(connection.client.register).toHaveBeenNthCalledWith(1, expect.objectContaining({ method: 'workspace/didChangeWatchedFiles' }), {
        watchers: [{ globPattern: { baseUri: pathToFileURL('/work/tools').href, pattern: 'extension.js' }, kind: 7 }]
      });
      expect(connection.client.register).toHaveBeenNthCalledWith(2, expect.anything(), {
        watchers: [{ globPattern: { baseUri: pathToFileURL('/work/node_modules/@acme/i18n').href, pattern: 'compiler.js' }, kind: 7 }]
      });
    });

    it('asks nothing of a client that cannot watch files or take a pattern relative to a folder', async () => {
      const { server, connection } = setup();
      server.onInitialize({ workspaceFolders: null, capabilities: { workspace: { didChangeWatchedFiles: { dynamicRegistration: true } } } } as never);
      projects.handlers.watch(['/work/tools/extension.js']);
      server.onInitialize({ workspaceFolders: null, capabilities: { workspace: { didChangeWatchedFiles: { relativePatternSupport: true } } } } as never);
      projects.handlers.watch(['/work/tools/extension.js']);
      projects.handlers.watch([]);
      await vi.runAllTimersAsync();

      expect(connection.client.register).not.toHaveBeenCalled();
    });

    it('logs the error of a client refusing the watchers, and goes on', async () => {
      const { server, connection } = setup();
      server.onInitialize(watchingClient);
      connection.client.register.mockRejectedValue(new Error('refused'));

      projects.handlers.watch(['/work/tools/extension.js']);
      await vi.runAllTimersAsync();

      expect(connection.console.error).toHaveBeenCalledWith(expect.stringMatching(/^Xaendar: Error: refused/));
    });
  });
});
