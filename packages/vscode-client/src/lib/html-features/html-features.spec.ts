import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompletionItemProvider, DocumentHighlightProvider, DocumentSymbolProvider, HoverProvider, RenameProvider, TextDocument, TextDocumentContentProvider } from 'vscode';
import { registerHtmlFeatures } from './html-features';

const mocks = vi.hoisted(() => ({
  executeCommand: vi.fn(),
  openTextDocument: vi.fn(),
  dispose: vi.fn(),
  registered: {} as Record<string, unknown[]>,
  textDocuments: [] as unknown[]
}));

vi.mock('vscode', () => {
  const register = (name: string) => (...args: unknown[]) => {
    mocks.registered[name] = args;
    return { dispose: () => mocks.dispose(name) };
  };

  return {
    commands: { executeCommand: mocks.executeCommand },
    CompletionItemKind: { Text: 0, Property: 9 },
    Disposable: { from: (...disposables: { dispose(): void }[]) => ({ dispose: () => disposables.forEach(disposable => disposable.dispose()) }) },
    Hover: class { constructor(public contents: unknown, public range: unknown) {} },
    languages: {
      registerCompletionItemProvider: register('completion'),
      registerHoverProvider: register('hover'),
      registerDocumentSymbolProvider: register('symbols'),
      registerDocumentHighlightProvider: register('highlights'),
      registerRenameProvider: register('rename')
    },
    Uri: { from: (parts: unknown) => parts },
    workspace: { textDocuments: mocks.textDocuments, openTextDocument: mocks.openTextDocument, registerTextDocumentContentProvider: register('content') },
    WorkspaceEdit: class { public edits: unknown[] = []; public set(uri: unknown, edits: unknown): void { this.edits.push(uri, edits); } }
  };
});

const template = { uri: { toString: () => 'file:///app/a.xd.component.html' }, version: 3, getText: () => '<p>a</p>' } as unknown as TextDocument;
const htmlCopy = { scheme: 'xaendar-html', path: '/3.html', query: 'file:///app/a.xd.component.html' };
const position = { line: 0, character: 1 };

/**
 * The provider registered for a feature, whose requests the specs make with a template and, when it asks for one, a position.
 */
function providerOf<T>(name: string): { [K in keyof Required<T>]: (...args: unknown[]) => unknown } {
  return mocks.registered[name][1] as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.textDocuments.length = 0;
  registerHtmlFeatures();
});

describe('registerHtmlFeatures', () => {
  it('serves the language of the templates only, until disposed', () => {
    for (const name of ['completion', 'hover', 'symbols', 'highlights', 'rename']) {
      expect(mocks.registered[name][0]).toBe('xaendar-template');
    }

    registerHtmlFeatures().dispose();
    expect(mocks.dispose.mock.calls.flat()).toEqual(['content', 'completion', 'hover', 'symbols', 'highlights', 'rename']);
  });

  it('gives the HTML copy the text of its template, and none once the template is closed', () => {
    const { provideTextDocumentContent } = providerOf<TextDocumentContentProvider>('content');

    expect(mocks.registered['content'][0]).toBe('xaendar-html');
    expect(provideTextDocumentContent(htmlCopy)).toBeUndefined();

    mocks.textDocuments.push(template);
    expect(provideTextDocumentContent(htmlCopy)).toBe('<p>a</p>');
  });

  it('asks the completions of HTML at the same position, with the character that asked for them', async () => {
    const completions = { items: [{ label: 'button', kind: 9 }], isIncomplete: true };
    mocks.executeCommand.mockResolvedValue(completions);

    expect(await providerOf<CompletionItemProvider>('completion').provideCompletionItems(template, position, {}, { triggerCharacter: '<' })).toEqual({ items: [{ label: 'button', kind: 9 }], isIncomplete: true });
    expect(mocks.executeCommand).toHaveBeenCalledWith('vscode.executeCompletionItemProvider', htmlCopy, position, '<');
    expect(mocks.registered['completion'].slice(2)).toContain('<');
  });

  it('leaves out the words of the document and the abbreviations of Emmet, which VS Code proposes in the templates by itself', async () => {
    mocks.executeCommand.mockResolvedValue({ items: [{ label: 'word', kind: 0 }, { label: 'ul>li', detail: 'Emmet Abbreviation' }, { label: 'ul', kind: 9 }], isIncomplete: false });

    expect(await providerOf<CompletionItemProvider>('completion').provideCompletionItems(template, position, {}, {})).toEqual({ items: [{ label: 'ul', kind: 9 }], isIncomplete: false });
  });

  it('shows the hovers of HTML as one, and none when there are none', async () => {
    const { provideHover } = providerOf<HoverProvider>('hover');

    mocks.executeCommand.mockResolvedValueOnce([{ contents: ['a'], range: 'range' }, { contents: ['b', 'c'] }]).mockResolvedValueOnce([]);

    expect(await provideHover(template, position)).toEqual({ contents: ['a', 'b', 'c'], range: 'range' });
    expect(mocks.executeCommand).toHaveBeenCalledWith('vscode.executeHoverProvider', htmlCopy, position);
    expect(await provideHover(template, position)).toBeUndefined();
  });

  it('lists the symbols of HTML with the ones inside them, and none when there are none', async () => {
    const { provideDocumentSymbols } = providerOf<DocumentSymbolProvider>('symbols');
    const inner = { name: 'b', children: [] };
    const outer = { name: 'p', children: [inner] };

    mocks.executeCommand.mockResolvedValueOnce([outer]).mockResolvedValueOnce(undefined);

    expect(await provideDocumentSymbols(template)).toEqual([outer, inner]);
    expect(mocks.executeCommand).toHaveBeenCalledWith('vscode.executeDocumentSymbolProvider', htmlCopy);
    expect(await provideDocumentSymbols(template)).toBeUndefined();
  });

  it('highlights what HTML highlights', async () => {
    mocks.executeCommand.mockResolvedValue('highlights');

    expect(await providerOf<DocumentHighlightProvider>('highlights').provideDocumentHighlights(template, position)).toBe('highlights');
    expect(mocks.executeCommand).toHaveBeenCalledWith('vscode.executeDocumentHighlights', htmlCopy, position);
  });

  it('renames in the template the tags HTML renames in its copy, and nothing where it has none', async () => {
    const { provideRenameEdits } = providerOf<RenameProvider>('rename');

    mocks.executeCommand.mockResolvedValueOnce({ get: (uri: unknown) => [uri, 'both tags'] }).mockResolvedValueOnce(undefined);

    expect(await provideRenameEdits(template, position, 'b')).toEqual({ edits: [template.uri, [htmlCopy, 'both tags']] });
    expect(mocks.executeCommand).toHaveBeenCalledWith('vscode.executeDocumentRenameProvider', htmlCopy, position, 'b');
    expect(mocks.openTextDocument).toHaveBeenCalledWith(htmlCopy);
    expect(mocks.openTextDocument.mock.invocationCallOrder[0]).toBeLessThan(mocks.executeCommand.mock.invocationCallOrder[0]);
    expect(await provideRenameEdits(template, position, 'b')).toEqual({ edits: [template.uri, []] });
  });
});
