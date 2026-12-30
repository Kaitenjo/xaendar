import { commands, CompletionItemKind, type CompletionList, Disposable, type DocumentHighlight, type DocumentSymbol, Hover, languages, type SymbolInformation, type TextDocument, Uri, workspace, WorkspaceEdit } from 'vscode';
import { TEMPLATE_LANGUAGE } from '../constants/template-language.const';

/**
 * The scheme of the HTML copies of the templates.
 */
const HTML_COPY_SCHEME = 'xaendar-html';

/**
 * A symbol of the outline as the command of VS Code gives it, of both the shapes it can have.
 */
type HtmlSymbol = SymbolInformation & DocumentSymbol;

/**
 * The characters after which the HTML support of VS Code proposes its completions.
 */
const COMPLETION_TRIGGERS = ['.', ':', '<', '"', '=', '/'];

/**
 * What Emmet writes beside its completions. It reads the templates by itself (`emmet.includeLanguages`).
 */
const EMMET_DETAIL = 'Emmet Abbreviation';

/**
 * Gives the templates what VS Code, and the other extensions, give HTML: completions, hover, outline, highlight of the matching tag and rename of both.
 *
 * The templates have a language of their own, so nothing registered for HTML answers for them: each request is made
 * again on a read-only copy of the template whose language is HTML, with the same text and so the same positions.
 *
 * @returns What takes the features away.
 */
export function registerHtmlFeatures(): Disposable {
  return Disposable.from(
    workspace.registerTextDocumentContentProvider(HTML_COPY_SCHEME, {
      provideTextDocumentContent: uri => workspace.textDocuments.find(document => document.uri.toString() === uri.query)?.getText()
    }),
    languages.registerCompletionItemProvider(TEMPLATE_LANGUAGE, {
      provideCompletionItems: async (document, position, _token, { triggerCharacter }) => {
        const completions = await commands.executeCommand<CompletionList>('vscode.executeCompletionItemProvider', toHtmlCopy(document), position, triggerCharacter);
        // Where HTML has nothing to propose VS Code gives the words of the document (Text), which would mix with the members of an expression
        completions.items = completions.items.filter(({ kind, detail }) => kind !== CompletionItemKind.Text && detail !== EMMET_DETAIL);
        return completions;
      }
    }, ...COMPLETION_TRIGGERS),
    languages.registerHoverProvider(TEMPLATE_LANGUAGE, {
      provideHover: async (document, position) => {
        const hovers = await commands.executeCommand<Hover[]>('vscode.executeHoverProvider', toHtmlCopy(document), position);
        return hovers.length ? new Hover(hovers.flatMap(({ contents }) => contents), hovers[0].range) : undefined;
      }
    }),
    languages.registerDocumentSymbolProvider(TEMPLATE_LANGUAGE, {
      provideDocumentSymbols: async document => {
        const symbols = await commands.executeCommand<HtmlSymbol[] | undefined>('vscode.executeDocumentSymbolProvider', toHtmlCopy(document));
        return symbols && flattenSymbols(symbols);
      }
    }),
    languages.registerDocumentHighlightProvider(TEMPLATE_LANGUAGE, {
      provideDocumentHighlights: (document, position) =>
        commands.executeCommand<DocumentHighlight[]>('vscode.executeDocumentHighlights', toHtmlCopy(document), position)
    }),
    languages.registerRenameProvider(TEMPLATE_LANGUAGE, {
      provideRenameEdits: async (document, position, newName) => {
        const copy = toHtmlCopy(document);
        // Unlike the others this command fails on a document that is not open: VS Code gives it the name inside an array
        await workspace.openTextDocument(copy);
        const copyEdit = await commands.executeCommand<WorkspaceEdit | undefined>('vscode.executeDocumentRenameProvider', copy, position, newName);
        const edit = new WorkspaceEdit();
        edit.set(document.uri, copyEdit?.get(copy) ?? []);
        return edit;
      }
    })
  );
}

/**
 * Lists the symbols of an outline with the ones inside them. VS Code reads the ones its command gives as a flat list, whose
 * tree it builds from their ranges: it would leave out the children.
 *
 * @param symbols - The symbols of a level.
 * @returns The symbols of that level and of the ones below.
 */
function flattenSymbols(symbols: HtmlSymbol[]): HtmlSymbol[] {
  return symbols.flatMap(symbol => [symbol, ...flattenSymbols(symbol.children as HtmlSymbol[])]);
}

/**
 * Names the HTML copy of a template. VS Code reads the text of a copy once, when it opens it: the version in the path
 * gives each text its own, and the extension of the path its language.
 *
 * @param document - The template.
 * @returns The URI of the copy.
 */
function toHtmlCopy({ uri, version }: TextDocument): Uri {
  return Uri.from({ scheme: HTML_COPY_SCHEME, path: `/${version}.html`, query: uri.toString() });
}
