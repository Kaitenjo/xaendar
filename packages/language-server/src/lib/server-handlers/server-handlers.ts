import { analyzeTemplate, COMPONENT_FILE_SUFFIX, disposeProjectLanguageServices, findUnusedImports, getComponentDefinition, getComponentDiagnostics, getTemplateCompletions, getTemplateAttributeValueCompletions, getTemplateDefinition, getTemplateContentTemplateCompletions, getTemplateDiagnostics, getTemplateDirectiveValueCompletions, getTemplateExportPartsCompletions, getTemplateExpressionCompletions, getTemplateFormatting, getTemplateHover, getTemplateImportCompletions, getTemplateImportPathCompletions, getTemplateKeyEventCompletions, getTemplateKeywordCompletions, getTemplateSelectorCompletions, getTemplateSemanticTokens, getTemplateSourceBindingCompletions, getTemplateStyleCompletions, getTemplateTriggerCompletions, invalidateTemplateMetadata, normalizeFileName, organizeTemplateImports, removeDocumentOverlay, removeTemplateAnalysis, removeTemplateImport, resolveModulesAgain, setDocumentOverlay, TEMPLATE_SEMANTIC_TOKEN_MODIFIERS, TEMPLATE_SEMANTIC_TOKEN_TYPES, type ExtensionErrorReporter, type TemplateAnalysis, type TemplateAnalysisResult, type TemplateCompletion, type TemplateDefinition, readProjectConfig } from '@xaendar/language-core';
import { lstatSync } from 'node:fs';
import { lstat, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, extname, join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { TextDocument } from 'vscode-languageserver-textdocument';
import { type CodeAction, CodeActionKind, type CodeActionParams, type CompletionItem, type CompletionParams, type Connection, type DefinitionParams, type Diagnostic, DiagnosticSeverity, DiagnosticTag, DidChangeWatchedFilesNotification, type DidChangeWatchedFilesParams, type DocumentFormattingParams, FileChangeType, type FileSystemWatcher, type Hover, type HoverParams, type InitializeParams, type InitializeResult, InsertTextFormat, type LocationLink, MarkupKind, type SemanticTokens, SemanticTokensBuilder, type SemanticTokensParams, type TextDocuments, TextDocumentSyncKind, type TextEdit, WatchKind, type WorkspaceFoldersChangeEvent } from 'vscode-languageserver/node';
import { ProjectExtensions } from '../project-extensions/project-extensions';
import { TemplateRegistry } from '../template-registry/template-registry';
import { TokenSupport } from '../token-support/token-support';
import type { DocumentAnalysis } from '../types/document-analysis.type';
import { Debouncer } from '../utils/debounce/debounce.utils';
import { fromUri, getDocument, toCompletionItemKind, toRange, toSeverity } from '../utils/lsp/lsp.utils';

/**
 * Suffix of the templates of the components.
 */
const TEMPLATE_SUFFIX = '.xd.component.html';

/**
 * Suffix of the TypeScript files that can declare the components.
 */
const TYPESCRIPT_SUFFIX = '.ts';

/**
 * The configuration file of a Xaendar project, whose `customElements` patterns change how the templates are checked.
 */
const XAENDAR_CONFIG_FILE = 'xaendar.json';

/**
 * The files of a project whose change can change its compiler extensions: the dependencies providing them are declared in
 * its `package.json`, and installed from the lock file of its package manager.
 */
const PACKAGE_FILE = /^(package(-lock)?\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lock)$/;

/**
 * The folders of the packages, created when one is installed: `node_modules`, a package or a scope, and what a package of a
 * scope holds at most.
 */
const PACKAGE_FOLDER = /[\\/]node_modules([\\/][^\\/]+){0,2}$/;

/**
 * The files a TypeScript file or a template can import, beside the TypeScript files (see {@link TYPESCRIPT_SUFFIX}).
 */
const MODULE_FILE = /\.([cm][jt]s|jsx?|tsx|json)$/;

/**
 * The configuration files of a TypeScript project, whose compiler options the templates are checked with.
 */
const PROJECT_CONFIG_FILE = /^[jt]sconfig.*\.json$/;

/**
 * The files a `@WebComponent` decorator leads to: the templates and the stylesheets.
 */
const DECORATOR_FILE = /\.(html|css|scss|sass|less|pcss|postcss|sss|styl|stylus)$/;

/**
 * The stylesheets, whose custom properties are the only thing the server knows of them.
 */
const STYLESHEET_FILE = /\.(css|scss|sass|less|pcss|postcss|sss|styl|stylus)$/;

/**
 * The files and the folders the server asks the client to watch.
 */
const WATCHERS: FileSystemWatcher[] = [
  // The client reports a folder created, moved or deleted alone, not the files it holds
  { globPattern: '**/*', kind: WatchKind.Create | WatchKind.Delete },
  // The modules, and with the .json ones the configuration of the project and what it depends on
  { globPattern: '**/*.{ts,cts,mts,tsx,js,cjs,mjs,jsx,json}', kind: WatchKind.Change },
  { globPattern: '**/*.{html,css,scss,sass,less,pcss,postcss,sss,styl,stylus}', kind: WatchKind.Change },
  // The lock files that are no .json
  { globPattern: '**/{pnpm-lock.yaml,yarn.lock,bun.lock}', kind: WatchKind.Change }
];

/**
 * Milliseconds a template waits, after the last change, before being validated again.
 */
const VALIDATION_DELAY = 250;

/**
 * The width, in columns, a line of a template stays within when it is formatted, unless the user sets `xaendar.format.printWidth`.
 */
const DEFAULT_PRINT_WIDTH = 120;

/**
 * The narrowest width accepted for `xaendar.format.printWidth`.
 */
const MIN_PRINT_WIDTH = 40;

/**
 * The Xaendar language server: diagnostics, definitions, hovers, semantic tokens and completions for the templates open in
 * the editor. The TypeScript files of the components the client synchronizes get the diagnostics of their
 * `@WebComponent` decorators, and are read so that the templates see their unsaved changes. The stylesheets get what the
 * design tokens of their project tell, beside the language server of CSS.
 */
export class XaendarLanguageServer {
  /**
   * The template ↔ component index of the workspace.
   */
  private readonly _registry = new TemplateRegistry();
  /**
   * The validations of the templates pending while the user is typing, keyed by URI.
   */
  private readonly _validations = new Debouncer(VALIDATION_DELAY, error => this._logError(error));
  /**
   * The last analysis of each open template, keyed by URI.
   */
  private readonly _analyses = new Map<string, DocumentAnalysis>();
  /**
   * The semantic tokens the client was last given of each open template, encoded, with the version of the template, keyed by
   * URI: only for a client that can be told to ask for them again (see {@link _refreshSemanticTokens}).
   */
  private readonly _sentTokens = new Map<string, { readonly version: number, readonly data: readonly number[] }>();
  /**
   * The compiler extensions of each project, loaded before its templates are analyzed.
   */
  private readonly _projects = new ProjectExtensions({
    error: error => this._logError(error),
    warn: message => this._connection.console.warn(message),
    trusts: (dir, projectDir) => this._isTrusted(dir, projectDir),
    watch: files => void this._watchExtensionFiles(files)
  });
  /**
   * Why the `tsconfig.json` of each folder of templates analyzed cannot be read, `undefined` for one that can (see
   * {@link _reportConfigError}).
   */
  private readonly _configErrors = new Map<string, string | undefined>();
  /**
   * The design tokens of each project listing some.
   */
  private readonly _tokens = new TokenSupport();
  /**
   * The errors the extensions threw from their functions for the editor, already logged: each one is logged once, until
   * the extensions are loaded again.
   */
  private readonly _reportedExtensionErrors = new Set<string>();
  /**
   * The modules of the extensions the client was asked to watch.
   */
  private readonly _watchedExtensionFiles = new Set<string>();
  /**
   * Told of the errors the extensions throw from their functions for the editor: logs them, once each.
   */
  private readonly _reportExtensionError: ExtensionErrorReporter = (error, extension, hook) => {
    // Told apart by what they say: the stack of the same error differs from a request to the next
    const key = `${extension}\0${hook}\0${error instanceof Error ? error.message : String(error)}`;
    if (!this._reportedExtensionErrors.has(key)) {
      this._reportedExtensionErrors.add(key);
      this._logError(`The compiler extension "${extension}" failed in ${hook}, which is skipped for the request: ${error instanceof Error ? error.stack : String(error)}`);
    }
  };
  /**
   * The absolute paths of the workspace folders.
   */
  private _workspaceRoots = new Array<string>();
  /**
   * Whether the client answers the requests for its settings.
   */
  private _hasConfiguration = false;
  /**
   * Whether the client takes a folder and a pattern as the pattern of a watcher, which the modules of the compiler
   * extensions are watched with.
   */
  private _watchesRelativePatterns = false;
  /**
   * Whether the client watches the files the server asks for: without it the components of a template are read again each
   * time it is validated (see {@link _indexComponentsOf}), and the modules it misses are looked for again.
   */
  private _watchesFiles = false;
  /**
   * Whether the client asks for the semantic tokens again when it is told to.
   */
  private _refreshesTokens = false;
  /**
   * Whether the client reports the workspace folders added and removed.
   */
  private _reportsWorkspaceFolders = false;

  /**
   * Creates the server.
   *
   * @param _connection - The connection with the client.
   * @param _documents - The documents open in the client.
   */
  constructor(private readonly _connection: Connection, private readonly _documents: TextDocuments<TextDocument>) { }

  /**
   * Registers the handlers and starts listening to the client.
   */
  public listen(): void {
    const connection = this._connection;
    connection.onInitialize(params => this.onInitialize(params));
    connection.onInitialized(() => this.onInitialized());
    connection.onDidChangeWatchedFiles(params => this.onDidChangeWatchedFiles(params));
    connection.onDefinition(params => this.onDefinition(params));
    connection.onHover(params => this.onHover(params));
    connection.onCompletion(params => this.onCompletion(params));
    connection.onCodeAction(params => this.onCodeAction(params));
    connection.onDocumentFormatting(params => this.onDocumentFormatting(params));
    connection.languages.semanticTokens.on(params => this.onSemanticTokens(params));
    connection.onShutdown(() => this.onShutdown());
    // The documents drop the promises of their listeners: a rejection nobody catches would end the process
    this._documents.onDidChangeContent(({ document }) => this.onDidChangeContent(document).catch(error => this._logError(error)));
    this._documents.onDidClose(({ document }) => this.onDidClose(document).catch(error => this._logError(error)));
    this._documents.listen(connection);
    connection.listen();
  }

  /**
   * Captures the workspace folders and declares the capabilities of the server.
   *
   * @param params - The initialize request.
   * @returns The capabilities of the server.
   */
  public onInitialize({ workspaceFolders, rootUri, capabilities }: InitializeParams): InitializeResult {
    this._workspaceRoots = workspaceFolders?.map(({ uri }) => fromUri(uri)) ?? (rootUri ? [fromUri(rootUri)] : []);
    this._hasConfiguration = !!capabilities?.workspace?.configuration;
    this._watchesFiles = !!capabilities?.workspace?.didChangeWatchedFiles?.dynamicRegistration;
    this._watchesRelativePatterns = !!capabilities?.workspace?.didChangeWatchedFiles?.relativePatternSupport;
    this._refreshesTokens = !!capabilities?.workspace?.semanticTokens?.refreshSupport;
    this._reportsWorkspaceFolders = !!capabilities?.workspace?.workspaceFolders;

    return {
      capabilities: {
        textDocumentSync: TextDocumentSyncKind.Incremental,
        definitionProvider: true,
        hoverProvider: true,
        completionProvider: { triggerCharacters: ['.', '(', '<', '@', '*', '/'] },
        codeActionProvider: { codeActionKinds: [CodeActionKind.QuickFix, CodeActionKind.SourceOrganizeImports] },
        documentFormattingProvider: true,
        semanticTokensProvider: {
          legend: { tokenTypes: [...TEMPLATE_SEMANTIC_TOKEN_TYPES], tokenModifiers: [...TEMPLATE_SEMANTIC_TOKEN_MODIFIERS] },
          full: true
        },
        workspace: { workspaceFolders: { supported: true, changeNotifications: true } }
      }
    };
  }

  /**
   * Asks the client to watch the files and the folders, follows the workspace folders, indexes the components of the
   * workspace, then validates the templates already open, also when the indexing fails.
   */
  public async onInitialized(): Promise<void> {
    try {
      if (this._reportsWorkspaceFolders) {
        this._connection.workspace.onDidChangeWorkspaceFolders(event => this.onDidChangeWorkspaceFolders(event).catch(error => this._logError(error)));
      }

      if (this._watchesFiles) {
        await this._connection.client.register(DidChangeWatchedFilesNotification.type, { watchers: WATCHERS });
      }

      await this._registry.build(this._workspaceRoots);
    } finally {
      this._scheduleOpenTemplatesValidation();
    }
  }

  /**
   * Indexes the components of the workspace folders added, forgets the ones of the folders removed that no folder still
   * open holds, and validates the open templates again.
   *
   * @param event - The folders added and removed.
   */
  public async onDidChangeWorkspaceFolders({ added, removed }: WorkspaceFoldersChangeEvent): Promise<void> {
    const removedFolders = removed.map(({ uri }) => fromUri(uri));
    const addedFolders = added.map(({ uri }) => fromUri(uri));
    this._workspaceRoots = this._workspaceRoots.filter(root => !removedFolders.includes(root)).concat(addedFolders);

    const foldersToIndex = new Set(addedFolders);
    for (let i = 0; i < removedFolders.length; i++) {
      const folder = removedFolders[i];
      // A folder still open may hold it, whose components are its own too
      if (!this._isIndexed(folder)) {
        this._registry.removeFolder(folder);
        // The ones still open inside it lost theirs
        this._workspaceRoots.filter(root => isInside(root, folder)).forEach(root => foldersToIndex.add(root));
      }
    }

    for (const folder of foldersToIndex) {
      await this._registry.indexFolder(folder);
    }

    // The projects whose extensions may run are the ones of the folders opened
    this._projects.invalidate();
    this._scheduleOpenTemplatesValidation();
  }

  /**
   * Validates a template again after a change, with the open templates whose analysis reads it (the `exportparts` of
   * the components it is the template of), or applies the change of a TypeScript file to the templates depending on it. The
   * custom properties a document declares and reads change what is known of the ones of the others. All are read with their unsaved text (`setDocumentOverlay`). A document that is not a file on disk, such as the
   * copy of a file a diff shows (`git:`), is left out: its text would replace the one of the file.
   *
   * @param document - The changed document.
   */
  public async onDidChangeContent(document: TextDocument): Promise<void> {
    if (!isFile(document)) {
      return;
    }

    if (isTemplate(document)) {
      const fileName = fromUri(document.uri);
      setDocumentOverlay(fileName, document.getText());
      this._scheduleValidation(document.uri);
      this._scheduleDependentTemplates(normalizeFileName(fileName));
      this._scheduleOpenStylesheetsValidation();
    } else if (isStylesheet(document)) {
      setDocumentOverlay(fromUri(document.uri), document.getText());
      this._scheduleTokensValidation(document);
    } else {
      const fileName = fromUri(document.uri);
      setDocumentOverlay(fileName, document.getText());
      await this._onTypeScriptFileChanged(fileName);
    }
  }

  /**
   * Forgets a closed template, whose file on disk the open templates reading it read again, or reads the file on disk
   * again for a closed TypeScript file. A document that is not a file on disk is left out, as by `onDidChangeContent`.
   *
   * @param document - The closed document.
   */
  public async onDidClose(document: TextDocument): Promise<void> {
    if (!isFile(document)) {
      return;
    }

    if (isTemplate(document)) {
      const fileName = fromUri(document.uri);
      this._validations.cancel(document.uri);
      this._analyses.delete(document.uri);
      this._sentTokens.delete(document.uri);
      removeTemplateAnalysis(fileName);
      removeDocumentOverlay(fileName);
      this._scheduleDependentTemplates(normalizeFileName(fileName));
      this._scheduleOpenStylesheetsValidation();
      await this._connection.sendDiagnostics({ uri: document.uri, diagnostics: [] });
    } else if (isStylesheet(document)) {
      removeDocumentOverlay(fromUri(document.uri));
      this._scheduleTokensValidation(document);
      this._validations.cancel(document.uri);
      await this._connection.sendDiagnostics({ uri: document.uri, diagnostics: [] });
    } else {
      const fileName = fromUri(document.uri);
      this._validations.cancel(document.uri);
      removeDocumentOverlay(fileName);
      await this._onTypeScriptFileChanged(fileName);
      await this._connection.sendDiagnostics({ uri: document.uri, diagnostics: [] });
    }
  }

  /**
   * Applies the changes of the modules watched by the client, the ones of a `xaendar.json` or of a `tsconfig.json` to every
   * open template (any can read the types of a module through its component, and no analysis lists the ones between them),
   * the folders created and deleted to the index, and the changes of the other files, the templates and the stylesheets a
   * decorator can lead to, to every open component file, and the ones of a template to the open templates whose analysis
   * reads it. A stylesheet of a project with design tokens can declare a name any of its open documents reads.
   *
   * @param params - The changes.
   */
  public async onDidChangeWatchedFiles({ changes }: DidChangeWatchedFilesParams): Promise<void> {
    for (let i = 0; i < changes.length; i++) {
      const { uri, type } = changes[i];
      const fileName = fromUri(uri);
      // Its ssr decides whether the blocks of the templates and the ssr option of the decorators are allowed
      if (basename(fileName) === XAENDAR_CONFIG_FILE) {
        // It lists the compiler extensions of the project, and its design tokens
        this._dropExtensions();
        this._tokens.invalidate();
        this._scheduleOpenStylesheetsValidation();
        this._scheduleOpenTemplatesValidation();
        this._scheduleOpenComponentsValidation();
        continue;
      }

      // The dependencies providing the compiler extensions, and the modules of the extensions
      if (PACKAGE_FILE.test(basename(fileName)) || this._projects.watches(fileName)) {
        this._dropExtensions();
        resolveModulesAgain();
        // A package installed can hold stylesheets of the tokens
        this._tokens.invalidate();
        this._scheduleOpenStylesheetsValidation();
        this._scheduleOpenTemplatesValidation();
        this._scheduleOpenComponentsValidation();
        continue;
      }

      if (PROJECT_CONFIG_FILE.test(basename(fileName))) {
        this._configErrors.clear();
        // Made with its former options: a request coming before the templates are validated again must not be answered from them
        this._analyses.clear();
        this._scheduleOpenTemplatesValidation();
        this._scheduleOpenComponentsValidation();
        continue;
      }

      // A folder is reported alone, without the files it holds
      this._tokens.invalidate(extname(fileName) ? fileName : undefined);
      this._scheduleOpenStylesheetsValidation();
      if (!fileName.endsWith(TYPESCRIPT_SUFFIX)) {
        if (STYLESHEET_FILE.test(fileName) && this._tokens.covers(fileName)) {
          this._scheduleOpenTemplatesValidation();
        }

        if (DECORATOR_FILE.test(fileName)) {
          this._scheduleDependentTemplates(normalizeFileName(fileName));
        } else {
          await this._onPathChanged(fileName, type);
        }

        this._scheduleOpenComponentsValidation();
        continue;
      }

      if (type === FileChangeType.Deleted) {
        this._registry.remove(fileName);
      }

      await this._onTypeScriptFileChanged(fileName);
      if (type === FileChangeType.Created) {
        this._onModulesCreated();
      } else {
        this._scheduleOpenTemplatesValidation();
      }
    }
  }

  /**
   * Finds the definitions of the symbol under the cursor in a template, or, in a component file, the template and
   * the style a `@WebComponent` decorator leads to; the declarations of a custom property in any document.
   *
   * @param params - The definition request.
   * @returns The locations of the definitions.
   */
  public async onDefinition({ textDocument, position }: DefinitionParams): Promise<LocationLink[]> {
    const document = this._documents.get(textDocument.uri);
    if (!document) {
      return [];
    }

    const offset = document.offsetAt(position);
    const declarations = this._tokens.getDefinitions(document, offset);
    if (declarations || isStylesheet(document)) {
      return this._toLocations(declarations ?? [], document);
    }

    if (!isTemplate(document)) {
      return this._toLocations(await getComponentDefinition(fromUri(document.uri), document.getText(), offset), document);
    }

    const analysis = (await this._getAnalysis(document))?.analysis;
    return analysis ? this._toLocations(getTemplateDefinition(analysis, offset, this._reportExtensionError), document) : [];
  }

  /**
   * Shows the signature and the JSDoc of the component, directive, property, event or symbol of an expression under
   * the cursor in a template, nothing while it doesn't compile, or the values of a custom property.
   *
   * @param params - The hover request.
   * @returns The hover, `null` if there is nothing to show.
   */
  public async onHover({ textDocument, position }: HoverParams): Promise<Hover | null> {
    const document = this._documents.get(textDocument.uri);
    if (!document) {
      return null;
    }

    const tokenHover = this._tokens.getHover(document, document.offsetAt(position));
    if (tokenHover) {
      return tokenHover;
    }

    const analysis = await this._getCurrentAnalysis(document);
    const hover = analysis && getTemplateHover(analysis, document.offsetAt(position), this._reportExtensionError);
    return hover ? { contents: { kind: MarkupKind.Markdown, value: hover.contents }, range: toRange(document, hover.span) } : null;
  }

  /**
   * Proposes the changes of the imports of a template: removing the unused import under the cursor (quick fix), and
   * organizing all of them, that is removing the unused ones, merging the statements importing from the same module
   * and sorting them (`source.organizeImports`, e.g. Alt+Shift+O); in any document, writing the name most likely meant for a
   * custom property written wrong (quick fix).
   *
   * @param params - The code action request.
   * @returns The code actions, none when there is nothing to change.
   */
  public async onCodeAction({ textDocument, range, context }: CodeActionParams): Promise<CodeAction[]> {
    const document = this._documents.get(textDocument.uri);
    if (!document) {
      return [];
    }

    const { only } = context;
    const actions = isWantedKind(CodeActionKind.QuickFix, only) ? this._tokens.getCodeActions(document, range) : [];
    if (!isTemplate(document)) {
      return actions;
    }

    const source = document.getText();
    const analysis = (await this._getAnalysis(document))?.analysis;

    const unused = analysis?.source === source && isWantedKind(CodeActionKind.QuickFix, only) ? findUnusedImports(analysis) : undefined;
    if (unused) {
      const [start, end] = [document.offsetAt(range.start), document.offsetAt(range.end)];
      for (let i = 0; i < unused.length; i++) {
        const change = start <= unused[i].span.end && end >= unused[i].span.start ? removeTemplateImport(source, unused[i]) : undefined;
        if (change) {
          actions.push({ title: `Remove unused import '${unused[i].name}'`, kind: CodeActionKind.QuickFix, isPreferred: true, edit: { changes: { [document.uri]: [{ range: toRange(document, change.span), newText: change.newText }] } } });
        }
      }
    }

    const organization = isWantedKind(CodeActionKind.SourceOrganizeImports, only) ? organizeTemplateImports(source, analysis) : undefined;
    if (organization) {
      actions.push({ title: 'Organize imports', kind: CodeActionKind.SourceOrganizeImports, edit: { changes: { [document.uri]: [{ range: toRange(document, organization.span), newText: organization.newText }] } } });
    }

    return actions;
  }

  /**
   * Writes in the log of the server why the `tsconfig.json` of a folder of templates cannot be read, once for all the
   * folders sharing it: the templates are analyzed all the same, with the options and the files TypeScript understood.
   *
   * N.B. The configuration is read for the first template of each folder alone, until one changes: finding its files walks
   * every folder it includes.
   *
   * @param dir - The folder.
   */
  private _reportConfigError(dir: string): void {
    if (this._configErrors.has(dir)) {
      return;
    }

    const { error } = readProjectConfig(dir);
    if (error && !Array.from(this._configErrors.values()).includes(error)) {
      this._connection.console.warn(`Xaendar: ${error}`);
    }

    this._configErrors.set(dir, error);
  }

  /**
   * Formats a template: its elements and control-flow blocks indented, the opening tags that don't fit the line written
   * one item per line, the spaces of its interpolations and block keywords made regular. The indentation is the one of
   * the editor, the width of the lines is `xaendar.format.printWidth`. It works while the template doesn't compile, as
   * long as its tags and blocks are closed.
   *
   * @param params - The formatting request.
   * @returns The edits, none if the document is not a template, is already formatted or cannot be read.
   */
  public async onDocumentFormatting({ textDocument, options }: DocumentFormattingParams): Promise<TextEdit[]> {
    const document = this._documents.get(textDocument.uri);
    if (!document || !isTemplate(document)) {
      return [];
    }

    const registry = await this._projects.get(fromUri(document.uri));
    const formatting = getTemplateFormatting(document.getText(), {
      indent: options.insertSpaces ? ' '.repeat(options.tabSize) : '\t',
      indentWidth: options.tabSize,
      printWidth: await this._getPrintWidth(document.uri)
    }, registry);

    return formatting ? [{ range: toRange(document, formatting.span), newText: formatting.newText }] : [];
  }

  /**
   * Reads the width of the lines of a formatted template from the settings of the client.
   *
   * @param uri - The URI of the template, which the settings can depend on.
   * @returns The width, the default one if the client has no such setting, or it is not a valid width.
   */
  private async _getPrintWidth(uri: string): Promise<number> {
    if (!this._hasConfiguration) {
      return DEFAULT_PRINT_WIDTH;
    }

    const settings = await this._connection.workspace.getConfiguration({ scopeUri: uri, section: 'xaendar.format' }) as { printWidth?: unknown } | null;
    return typeof settings?.printWidth === 'number' && settings.printWidth >= MIN_PRINT_WIDTH ? settings.printWidth : DEFAULT_PRINT_WIDTH;
  }

  /**
   * Computes the semantic tokens of a template, none while it doesn't compile.
   *
   * @param params - The semantic tokens request.
   * @returns The semantic tokens, encoded.
   */
  public async onSemanticTokens({ textDocument: { uri } }: SemanticTokensParams): Promise<SemanticTokens> {
    const document = this._documents.get(uri);
    if (!document) {
      return { data: [] };
    }

    // The client asks again by itself when the text changes meanwhile
    const { version } = document;
    const analysis = await this._getAnalysis(document);
    const tokens = this._encodeSemanticTokens(document, analysis);
    if (this._refreshesTokens && this._documents.get(uri)) {
      this._sentTokens.set(uri, { version, data: tokens.data });
    }

    return tokens;
  }

  /**
   * Proposes the completions at the cursor in a template: in the path of an `@import`, the modules and directories;
   * between its braces, the components and directives the module declares; on the tag name of an element or the
   * selector of a directive, the components and directives imported by the template; on the name of a `<template>`
   * among the children of a component, the templates it reads from its content; on the name of an attribute or
   * event, the bindings of the component or directive, and after `style.` the CSS properties, then their units; after a `@`, the blocks that can be written there; between the
   * parentheses of a `@defer` or of a `@hydrate`, their triggers, and of a `@placeholder` or of a `@loading`, their
   * parameters; in an
   * interpolation, in the method an event calls and in its arguments, in the condition of a block, the variables of
   * the template and the members of the component (see `getTemplateExpressionCompletions`); all of them also while the
   * template doesn't compile; in the other expressions, the ones of TypeScript, none while the template doesn't
   * compile or when the completion was triggered by the `(` of a call. In any document, after `var(` and `style.--`, the
   * custom properties of the project.
   *
   * @param params - The completion request.
   * @returns The completion items.
   */
  public async onCompletion({ textDocument, position, context }: CompletionParams): Promise<CompletionItem[]> {
    const document = this._documents.get(textDocument.uri);
    if (!document) {
      return [];
    }

    const offset = document.offsetAt(position);
    const names = this._tokens.getCompletions(document, offset);
    if (names && !isTemplate(document)) {
      return names;
    }

    const templatePath = fromUri(document.uri);
    const components = this._registry.resolve(templatePath);
    // The syntax the extensions add is read by every completion: the project is loaded first
    const registry = isTemplate(document) ? await this._projects.get(templatePath) : undefined;
    const completions = isTemplate(document)
      ? getTemplateImportPathCompletions(templatePath, document.getText(), offset)
        ?? await getTemplateImportCompletions(templatePath, document.getText(), offset)
        ?? await getTemplateContentTemplateCompletions(templatePath, document.getText(), offset, registry)
        ?? await getTemplateSelectorCompletions(templatePath, document.getText(), offset, registry)
        ?? getTemplateKeywordCompletions(templatePath, document.getText(), offset, registry)
        ?? getTemplateTriggerCompletions(document.getText(), offset, registry)
        ?? await getTemplateExportPartsCompletions(templatePath, document.getText(), offset, registry)
        ?? getTemplateStyleCompletions(document.getText(), offset, registry)
        ?? getTemplateKeyEventCompletions(document.getText(), offset, registry)
        ?? getTemplateAttributeValueCompletions(templatePath, document.getText(), offset, registry, this._reportExtensionError)
        ?? await getTemplateDirectiveValueCompletions(templatePath, document.getText(), offset, registry, this._reportExtensionError)
        ?? await getTemplateSourceBindingCompletions(templatePath, document.getText(), offset, registry, this._reportExtensionError)
        ?? (components && await getTemplateExpressionCompletions(templatePath, document.getText(), offset, components, context?.triggerCharacter, registry))
      : undefined;
    if (!this._documents.get(textDocument.uri)) {
      // Closed meanwhile: nothing else would forget the version analyzed for the completion
      removeTemplateAnalysis(templatePath);
      return [];
    }

    // After `style.` a property of CSS can be written as well as a custom one
    if (completions || names) {
      return this._toCompletionItems(completions ?? [], document).concat(names ?? []);
    }

    const analysis = (await this._getAnalysis(document))?.analysis;
    if (!analysis) {
      return [];
    }

    return this._toCompletionItems(analysis.source === document.getText() && context?.triggerCharacter !== '(' ? getTemplateCompletions(analysis, offset) : [], document);
  }

  /**
   * Cancels the pending validations and disposes the language services of the projects.
   */
  public onShutdown(): void {
    this._validations.dispose();
    disposeProjectLanguageServices();
  }

  /**
   * Analyzes a template and publishes its diagnostics.
   *
   * @param uri - The URI of the template.
   * @returns The analysis, `undefined` if the template is not open, or no longer once analyzed, or no component uses it.
   */
  public async validate(uri: string): Promise<TemplateAnalysisResult | undefined> {
    this._validations.cancel(uri);
    const document = this._documents.get(uri);
    const templatePath = fromUri(uri);
    if (document) {
      await this._indexComponentsOf(templatePath);
    }

    const components = this._registry.resolve(templatePath);
    if (!document || !components) {
      // The one made with the components it had answers no more
      this._analyses.delete(uri);
      if (document) {
        this._refreshSemanticTokens(document, undefined);
      }

      await this._connection.sendDiagnostics({ uri, diagnostics: [] });
      return undefined;
    }

    // Loaded before the text and the version are read: the template may change while the extensions load
    const registry = await this._projects.get(templatePath);
    const { version } = document;
    const result = await analyzeTemplate(templatePath, document.getText(), components, registry);
    this._reportConfigError(dirname(templatePath));
    if (!this._documents.get(uri)) {
      // Closed meanwhile: its diagnostics are cleared, and nothing else would forget this analysis
      removeTemplateAnalysis(templatePath);
      return undefined;
    }

    this._analyses.set(uri, { version, result });

    let problems = getTemplateDiagnostics(result, this._reportExtensionError);
    if (problems.length && !this._watchesFiles) {
      // The module they miss may have been created or installed since, which this client does not report
      resolveModulesAgain();
      problems = getTemplateDiagnostics(result, this._reportExtensionError);
    }

    await this._connection.sendDiagnostics({
      uri,
      version,
      diagnostics: problems.map(({ span, message, category, code, unnecessary }) => {
        const diagnostic: Diagnostic = { range: toRange(document, span), message, severity: toSeverity(category), code, source: 'xaendar' };
        if (unnecessary) {
          // The editor fades what the template doesn't need, like the unused imports of a TypeScript file
          diagnostic.tags = [DiagnosticTag.Unnecessary];
        }

        return diagnostic;
      }).concat(this._tokens.getDiagnostics(document))
    });

    if (!this._documents.get(uri)) {
      // Closed meanwhile: its analysis can be asked nothing more
      return undefined;
    }

    this._refreshSemanticTokens(document, result);
    return result;
  }

  /**
   * Publishes the diagnostics of the `@WebComponent` decorators of a component file, with what the compiler extensions of
   * its project find in it (`CompilerExtension.checkModule`).
   *
   * @param uri - The URI of the component file.
   */
  public async validateComponent(uri: string): Promise<void> {
    this._validations.cancel(uri);
    const document = this._documents.get(uri);
    if (!document) {
      await this._connection.sendDiagnostics({ uri, diagnostics: [] });
      return;
    }

    const fileName = fromUri(uri);
    const registry = await this._projects.get(fileName);
    const { version } = document;
    const diagnostics = await getComponentDiagnostics(fileName, document.getText(), registry, this._reportExtensionError);

    await this._connection.sendDiagnostics({
      uri,
      version,
      diagnostics: diagnostics.map(({ span, message, warning }): Diagnostic => ({ range: toRange(document, span), message, severity: warning ? DiagnosticSeverity.Warning : DiagnosticSeverity.Error, source: 'xaendar' })).concat(this._tokens.getDiagnostics(document))
    });
  }

  /**
   * Publishes the warnings about the custom properties of a stylesheet.
   *
   * @param uri - The URI of the stylesheet.
   */
  public async validateStylesheet(uri: string): Promise<void> {
    const document = this._documents.get(uri);
    if (document) {
      await this._connection.sendDiagnostics({ uri, version: document.version, diagnostics: this._tokens.getDiagnostics(document) });
    }
  }

  /**
   * Completes what the index knows of the components of a template. A client that watches no file reports neither the
   * component files created nor the ones changed on disk: the ones known to use the template are read again, as their
   * classes may have been renamed. When none is known, the ones next to it are indexed; for the other clients only in a
   * folder of the workspace, whose template can be opened before the index is ready, or through a link (the index follows
   * none, see `findComponentFiles`).
   *
   * @param templatePath - The path of the template.
   */
  private async _indexComponentsOf(templatePath: string): Promise<void> {
    if (!this._watchesFiles) {
      for (const componentFile of [...this._registry.resolve(templatePath)?.keys() ?? []]) {
        await this._registry.index(componentFile);
      }
    }

    if (!this._registry.resolve(templatePath) && (!this._watchesFiles || this._isIndexed(templatePath))) {
      await this._registry.indexFolder(dirname(templatePath), false);
    }
  }

  /**
   * Returns the analysis of the current version of a template, analyzing it if needed. A component file has none: it
   * must not reach `validate`, whose empty diagnostics would replace the ones of its decorators.
   *
   * @param document - The template.
   * @returns The analysis, `undefined` if the document is not a template or no component uses it.
   */
  private async _getAnalysis(document: TextDocument): Promise<TemplateAnalysisResult | undefined> {
    if (!isTemplate(document)) {
      return undefined;
    }

    const analysis = this._analyses.get(document.uri);
    return analysis?.version === document.version ? analysis.result : await this.validate(document.uri);
  }

  /**
   * Returns the analysis of a template only if made from its current text (see {@link toCurrentAnalysis}).
   *
   * @param document - The template.
   * @returns The analysis of the current text, if any.
   */
  private async _getCurrentAnalysis(document: TextDocument): Promise<TemplateAnalysis | undefined> {
    return toCurrentAnalysis(document, await this._getAnalysis(document));
  }

  /**
   * Encodes the semantic tokens of a template, none while it doesn't compile.
   *
   * @param document - The template.
   * @param result - Its analysis, if any.
   * @returns The semantic tokens.
   */
  private _encodeSemanticTokens(document: TextDocument, result: TemplateAnalysisResult | undefined): SemanticTokens {
    const builder = new SemanticTokensBuilder();
    const analysis = toCurrentAnalysis(document, result);
    const tokens = analysis ? getTemplateSemanticTokens(analysis, this._reportExtensionError) : [];
    for (let i = 0; i < tokens.length; i++) {
      const { span, type, modifiers } = tokens[i];
      const { line, character } = document.positionAt(span.start);
      const modifierBits = modifiers.reduce((bits, modifier) => bits | 1 << TEMPLATE_SEMANTIC_TOKEN_MODIFIERS.indexOf(modifier), 0);
      builder.push(line, character, span.end - span.start, TEMPLATE_SEMANTIC_TOKEN_TYPES.indexOf(type), modifierBits);
    }

    return builder.build();
  }

  /**
   * Tells the client to ask for the semantic tokens again when the ones it has of a template are no longer right though its
   * text did not change: another file changed, or the components of the workspace were found after it asked for them. The
   * client asks by itself after a change of the text.
   *
   * @param document - The template, just analyzed.
   * @param result - Its analysis, `undefined` when no component uses it any more.
   */
  private _refreshSemanticTokens(document: TextDocument, result: TemplateAnalysisResult | undefined): void {
    const sent = this._sentTokens.get(document.uri);
    if (sent?.version === document.version && sent.data.join() !== this._encodeSemanticTokens(document, result).data.join()) {
      // Not again until the client has asked: the request goes for every document
      this._sentTokens.clear();
      this._connection.languages.semanticTokens.refresh().catch(error => this._logError(error));
    }
  }

  /**
   * Forgets the compiler extensions loaded, so that the templates are analyzed with the ones their projects have now,
   * and what the editor knows of the templates analyzed with the former ones, which the caller validates again.
   */
  private _dropExtensions(): void {
    this._projects.invalidate();
    this._reportedExtensionErrors.clear();
    this._analyses.clear();
  }

  /**
   * Asks the client to watch the modules the compiler extensions of a project are loaded from, which are reloaded when
   * one changes. A client that cannot watch a file outside a pattern of its own (the Claude plugin has none) is not asked:
   * it reloads them when the server starts again.
   *
   * @param files - The paths of the modules, the ones already watched left out.
   */
  private async _watchExtensionFiles(files: readonly string[]): Promise<void> {
    const added = this._watchesFiles && this._watchesRelativePatterns ? files.filter(file => !this._watchedExtensionFiles.has(file)) : [];
    if (!added.length) {
      return;
    }

    for (let i = 0; i < added.length; i++) {
      this._watchedExtensionFiles.add(added[i]);
    }

    try {
      await this._connection.client.register(DidChangeWatchedFilesNotification.type, {
        watchers: added.map(file => ({ globPattern: { baseUri: pathToFileURL(dirname(file)).href, pattern: basename(file) }, kind: WatchKind.Create | WatchKind.Change | WatchKind.Delete }))
      });
    } catch (error) {
      this._logError(error);
    }
  }

  /**
   * Logs in the output of the client an error thrown while handling a document, instead of ending the process.
   *
   * @param error - The error.
   */
  private _logError(error: unknown): void {
    this._connection.console.error(`Xaendar: ${error instanceof Error ? error.stack : String(error)}`);
  }

  /**
   * Converts definitions into the locations of the client, reading the files not open in the editor from disk.
   *
   * @param definitions - The definitions.
   * @param source - The document the definitions were requested from.
   * @returns The locations of the definitions.
   */
  private _toLocations(definitions: readonly TemplateDefinition[], source: TextDocument): LocationLink[] {
    return definitions.map(({ fileName, span, origin }) => {
      const target = getDocument(fileName, uri => this._documents.get(uri));
      const range = toRange(target, span);
      const location: LocationLink = { targetUri: target.uri, targetRange: range, targetSelectionRange: range };
      if (origin) {
        location.originSelectionRange = toRange(source, origin);
      }

      return location;
    });
  }

  /**
   * Converts completions into the items of the client.
   *
   * @param completions - The completions.
   * @param document - The document the completions were requested from.
   * @returns The completion items.
   */
  private _toCompletionItems(completions: readonly TemplateCompletion[], document: TextDocument): CompletionItem[] {
    return completions.map(({ name, kind, sortText, detail, replacementSpan, additionalEdits, snippet, retrigger }) => {
      const item: CompletionItem = { label: name, kind: toCompletionItemKind(kind), sortText, detail };
      if (replacementSpan) {
        item.textEdit = { range: toRange(document, replacementSpan), newText: snippet ?? name };
      }

      if (snippet) {
        item.insertTextFormat = InsertTextFormat.Snippet;
      }

      if (retrigger) {
        item.command = { title: 'Suggest', command: 'editor.action.triggerSuggest' };
      }

      if (additionalEdits?.length) {
        item.additionalTextEdits = additionalEdits.map(({ span, newText }) => ({ range: toRange(document, span), newText }));
      }

      return item;
    });
  }

  /**
   * Applies the change of a TypeScript file: the metadata extracted from it are discarded, the index is updated if
   * it declares components, and the open templates depending on it are validated again, with the open component files,
   * whose selectors it can declare too.
   *
   * @param fileName - The path of the changed file.
   */
  private async _onTypeScriptFileChanged(fileName: string): Promise<void> {
    invalidateTemplateMetadata(fileName);
    if (fileName.endsWith(COMPONENT_FILE_SUFFIX)) {
      await this._registry.index(fileName);
    }

    this._scheduleDependentTemplates(normalizeFileName(fileName));
    this._scheduleOpenComponentsValidation();
    this._scheduleOpenStylesheetsValidation();
  }

  /**
   * Validates again the open templates depending on a file: the ones whose last analysis lists it in its `dependencies`,
   * and the ones of the components it declares.
   *
   * @param key - The normalized path of the file (see `normalizeFileName`).
   */
  private _scheduleDependentTemplates(key: string): void {
    const templates = this._documents.all().filter(isTemplate);
    for (let i = 0; i < templates.length; i++) {
      const document = templates[i];
      const dependencies = this._analyses.get(document.uri)?.result.analysis?.dependencies;
      let isAffected = !!dependencies?.has(key);
      const components = this._registry.resolve(fromUri(document.uri));
      if (!isAffected && components?.size) {
        for (const componentFile of components.keys()) {
          if (normalizeFileName(componentFile) === key) {
            isAffected = true;
            break;
          }
        }
      }

      if (isAffected) {
        this._scheduleValidation(document.uri);
      }
    }
  }

  /**
   * Validates the open templates again when modules were created or installed: any of them may import one, itself or through
   * its component, and none lists among its `dependencies` a module that was found nowhere.
   */
  private _onModulesCreated(): void {
    resolveModulesAgain();
    this._scheduleOpenTemplatesValidation();
  }

  /**
   * Applies the change of a path that is no TypeScript file: a folder created or deleted, a move or a rename being both, or
   * a module that is not a `.ts` one (`.js`, `.mts`, `.tsx`). The client reports the folder alone, not the files it holds:
   * the index takes or leaves its components, and the open templates may import its modules. The folder of a package only
   * holds modules to import. The other files created change nothing, and so does what else the index leaves out, such as
   * the hidden folders, but for the templates importing the very module.
   *
   * @param path - The path of the folder, or of a file that is no TypeScript file.
   * @param type - The change.
   */
  private async _onPathChanged(path: string, type: FileChangeType): Promise<void> {
    const isModule = MODULE_FILE.test(path);
    if (isModule) {
      invalidateTemplateMetadata(path);
      this._scheduleDependentTemplates(normalizeFileName(path));
    }

    if (type === FileChangeType.Created) {
      if (PACKAGE_FOLDER.test(path)) {
        this._onModulesCreated();
      } else if (this._isIndexed(path)) {
        const isFolder = await isDirectory(path);
        // A link to a folder is not searched, as the ones `findComponentFiles` meets
        if (await isDirectory(path, lstat)) {
          await this._registry.indexFolder(path);
        }

        if (isFolder || isModule) {
          this._onModulesCreated();
        }
      }

      return;
    }

    const isDeleted = type === FileChangeType.Deleted;
    const heldComponents = isDeleted && this._registry.removeFolder(path);
    // Nothing tells what a path deleted was: any may be a folder, which held modules
    if (heldComponents || ((isModule || isDeleted) && this._isIndexed(path))) {
      this._scheduleOpenTemplatesValidation();
    }
  }

  /**
   * Tells whether the index covers a path: inside a workspace folder, outside `node_modules`, `dist` and the hidden
   * folders.
   *
   * @param path - The path.
   * @returns `true` if the index covers it.
   */
  private _isIndexed(path: string): boolean {
    return this._workspaceRoots.some(root => isInside(path, root) && relative(root, path).split(sep).every(segment => !segment.startsWith('.') && segment !== 'node_modules' && segment !== 'dist'));
  }

  /**
   * Tells whether the code a folder names may run: it is inside a folder opened, or above one (the project whose `src` is
   * opened alone, the monorepo of a package) with files of the user. The files above may be of others, as in `/tmp`, where
   * anyone can leave a `xaendar.json` or a `node_modules`. Windows tells the owner of no file: there only the project itself
   * and the home folder of the user, where the others do not write, are trusted.
   *
   * @param dir - The folder of the project, the one of its `xaendar.json`, or one above with a `node_modules`.
   * @param projectDir - The folder of the project.
   * @returns `true` if it may; `false` for every folder of a client that opened none.
   */
  private _isTrusted(dir: string, projectDir: string): boolean {
    if (this._workspaceRoots.some(root => isInside(dir, root))) {
      return true;
    }

    return this._workspaceRoots.some(root => isInside(root, dir)) && (process.getuid ? holdsOwnCode(dir, process.getuid()) : dir === projectDir || isInside(dir, homedir()));
  }

  /**
   * Schedules the validation of every open template.
   */
  private _scheduleOpenTemplatesValidation(): void {
    const templates = this._documents.all().filter(isTemplate);
    for (let i = 0; i < templates.length; i++) {
      this._scheduleValidation(templates[i].uri);
    }
  }

  /**
   * Schedules the validation of every open component file, after the user stops typing in it.
   */
  private _scheduleOpenComponentsValidation(): void {
    const components = this._documents.all().filter(({ uri }) => uri.endsWith(COMPONENT_FILE_SUFFIX));
    for (let i = 0; i < components.length; i++) {
      const { uri } = components[i];
      this._validations.schedule(uri, () => this.validateComponent(uri));
    }
  }

  /**
   * Schedules the validation of every open stylesheet, after the user stops typing in it.
   */
  private _scheduleOpenStylesheetsValidation(): void {
    const stylesheets = this._documents.all().filter(isStylesheet);
    for (let i = 0; i < stylesheets.length; i++) {
      const { uri } = stylesheets[i];
      this._validations.schedule(uri, () => this.validateStylesheet(uri));
    }
  }

  /**
   * Schedules the validation of every open document, when a stylesheet belongs to a project with design tokens: it can
   * declare a name any of them reads. The stylesheet of another project changes nothing.
   *
   * @param document - The stylesheet.
   */
  private _scheduleTokensValidation({ uri }: TextDocument): void {
    if (this._tokens.covers(fromUri(uri))) {
      this._scheduleOpenStylesheetsValidation();
      this._scheduleOpenTemplatesValidation();
      this._scheduleOpenComponentsValidation();
    }
  }

  /**
   * Schedules the validation of a template, after the user stops typing in it.
   *
   * @param uri - The URI of the template.
   */
  private _scheduleValidation(uri: string): void {
    this._validations.schedule(uri, () => this.validate(uri));
  }
}

/**
 * Tells whether a path is a directory.
 *
 * @param path - The path.
 * @param readStats - How it is read: `lstat` for a link to a directory to be something else.
 * @returns `true` if it is a directory, `false` if it is something else or nothing.
 */
async function isDirectory(path: string, readStats: typeof stat | typeof lstat = stat): Promise<boolean> {
  return readStats(path).then(stats => stats.isDirectory(), () => false);
}

/**
 * Gives the analysis of a template only if made from its current text, i.e. if the template compiles: the last successful
 * analysis of a template that doesn't compile anymore has other offsets.
 *
 * @param document - The template.
 * @param result - Its last analysis, if any.
 * @returns The analysis of the current text, if any.
 */
function toCurrentAnalysis(document: TextDocument, result: TemplateAnalysisResult | undefined): TemplateAnalysis | undefined {
  return result?.analysis?.source === document.getText() ? result.analysis : undefined;
}

/**
 * Tells whether what names or holds code to run in a folder, `package.json`, `xaendar.json` and `node_modules`, belongs to
 * a user or to the administrator. A link belongs to who made it, whatever it leads to.
 *
 * @param dir - The path of the folder.
 * @param uid - The user.
 * @returns `true` if the ones it holds do.
 */
function holdsOwnCode(dir: string, uid: number): boolean {
  return ['package.json', XAENDAR_CONFIG_FILE, 'node_modules'].every(name => [0, uid].includes(lstatSync(join(dir, name), { throwIfNoEntry: false })?.uid ?? uid));
}

/**
 * Tells whether a folder is another one or is inside it.
 *
 * @param folder - The path of the folder.
 * @param parent - The path of the other one.
 * @returns `true` if it is.
 */
function isInside(folder: string, parent: string): boolean {
  return normalizeFileName(folder).replace(/\/?$/, '/').startsWith(normalizeFileName(parent).replace(/\/?$/, '/'));
}

/**
 * Tells whether a document is a file on disk, not a copy a client shows under another scheme, such as `git:`.
 *
 * @param document - The document.
 * @returns `true` if the document is a file.
 */
function isFile(document: TextDocument): boolean {
  return document.uri.startsWith('file:');
}

/**
 * Tells whether a document is the template of a component.
 *
 * @param document - The document.
 * @returns `true` if the document is a template.
 */
function isTemplate(document: TextDocument): boolean {
  return document.uri.endsWith(TEMPLATE_SUFFIX);
}

/**
 * Tells whether a document is a stylesheet.
 *
 * @param document - The document.
 * @returns `true` if the document is a stylesheet.
 */
function isStylesheet(document: TextDocument): boolean {
  return STYLESHEET_FILE.test(document.uri);
}

/**
 * Tells whether the client asks for the code actions of a kind: all of them when it names none, or the ones of the kinds
 * it names and of their sub-kinds.
 *
 * @param kind - The kind of the code actions.
 * @param only - The kinds the client asks for, if any.
 * @returns `true` when it asks for them.
 */
function isWantedKind(kind: string, only: readonly string[] | undefined): boolean {
  return !only?.length || only.some(wanted => kind === wanted || kind.startsWith(`${wanted}.`));
}
