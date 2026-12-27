import { describeVariable, DesignTokenProject, type DesignTokenWarning, findPageDeclaration, findVariableAt, findWrittenName } from '@xaendar/design-tokens';
import { readDocumentOverlay, readTokens, type TemplateDefinition } from '@xaendar/language-core';
import { dirname } from 'node:path';
import type { TextDocument } from 'vscode-languageserver-textdocument';
import { type CodeAction, CodeActionKind, type CompletionItem, CompletionItemKind, type Diagnostic, DiagnosticSeverity, type Hover, MarkupKind, type Range } from 'vscode-languageserver/node';
import { fromUri, toRange } from '../utils/lsp/lsp.utils';

/**
 * A value the editor shows as a color.
 */
const COLOR = /^(?:#[\da-f]{3,8}|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\))$/i;

/**
 * The design tokens of the projects open in the editor, whose `xaendar.json` lists some: the custom properties proposed,
 * described, found and checked in the templates, in the component files and in the stylesheets. A file of any other project
 * gets nothing.
 */
export class TokenSupport {
  /**
   * The projects read so far, by the folder of their `xaendar.json` and the stylesheets it lists.
   */
  private readonly _projects = new Map<string, DesignTokenProject>();

  /**
   * Forgets a file which changed on the disk, or every project, e.g. when a `xaendar.json` or the packages installed change.
   *
   * @param fileName - The path of the file, every project when left out.
   */
  public invalidate(fileName?: string): void {
    if (fileName === undefined) {
      this._projects.clear();
      return;
    }

    for (const project of this._projects.values()) {
      project.invalidate(fileName);
    }
  }

  /**
   * Tells whether a file belongs to a project with design tokens.
   *
   * @param fileName - The path of the file.
   * @returns `true` when it does.
   */
  public covers(fileName: string): boolean {
    return !!readTokens(dirname(fileName));
  }

  /**
   * Checks the custom properties of a document.
   *
   * @param document - The document.
   * @returns The warnings.
   */
  public getDiagnostics(document: TextDocument): Diagnostic[] {
    return this._getWarnings(document).map(({ span, message }) => ({ range: toRange(document, span), message, severity: DiagnosticSeverity.Warning, source: 'xaendar' }));
  }

  /**
   * Proposes to replace a name written wrong with the one most likely meant.
   *
   * @param document - The document.
   * @param range - The range the actions are asked for.
   * @returns The quick fixes.
   */
  public getCodeActions(document: TextDocument, range: Range): CodeAction[] {
    const [start, end] = [document.offsetAt(range.start), document.offsetAt(range.end)];
    return this._getWarnings(document)
      .filter(({ span, suggestion }) => suggestion && start <= span.end && end >= span.start)
      .map(({ span, suggestion }) => ({ title: `Change to '${suggestion}'`, kind: CodeActionKind.QuickFix, edit: { changes: { [document.uri]: [{ range: toRange(document, span), newText: suggestion! }] } } }));
  }

  /**
   * Proposes the custom properties of the project where one is written, the design tokens first.
   *
   * @param document - The document.
   * @param offset - The offset of the cursor.
   * @returns The completions, `undefined` where no custom property is written.
   */
  public getCompletions(document: TextDocument, offset: number): CompletionItem[] | undefined {
    const span = findWrittenName(document.getText(), offset);
    const project = span && this._getProject(document);
    if (!project) {
      return undefined;
    }

    const range = toRange(document, span);
    const { tokens, declarations } = project.variables;
    return Array.from(declarations, ([name, located]) => {
      // What a component declares for itself is not the value of the page
      const { value } = findPageDeclaration(tokens.get(name) ?? located);
      return {
        label: name,
        kind: COLOR.test(value) ? CompletionItemKind.Color : CompletionItemKind.Variable,
        detail: value,
        sortText: `${tokens.has(name) ? 0 : 1}${name}`,
        documentation: { kind: MarkupKind.Markdown, value: describeVariable(name, project.variables)! },
        textEdit: { range, newText: name }
      };
    });
  }

  /**
   * Describes the custom property under the cursor: its values, and what its comments say.
   *
   * @param document - The document.
   * @param offset - The offset of the cursor.
   * @returns The hover, `undefined` when there is no custom property a stylesheet declares.
   */
  public getHover(document: TextDocument, offset: number): Hover | undefined {
    const project = this._getProject(document);
    const variable = project && findVariableAt(project.readFile(fromUri(document.uri))!, offset);
    const value = variable && describeVariable(variable.name, project.variables);
    return value ? { contents: { kind: MarkupKind.Markdown, value }, range: toRange(document, variable.span) } : undefined;
  }

  /**
   * Finds where the custom property under the cursor is declared.
   *
   * @param document - The document.
   * @param offset - The offset of the cursor.
   * @returns The declarations, `undefined` when there is no custom property a stylesheet declares.
   */
  public getDefinitions(document: TextDocument, offset: number): TemplateDefinition[] | undefined {
    const project = this._getProject(document);
    const variable = project && findVariableAt(project.readFile(fromUri(document.uri))!, offset);
    return variable && project.variables.declarations.get(variable.name)?.map(({ path, span }) => ({ fileName: path, span, origin: variable.span }));
  }

  /**
   * Finds the warnings about the custom properties of a document.
   *
   * @param document - The document.
   * @returns The warnings.
   */
  private _getWarnings(document: TextDocument): DesignTokenWarning[] {
    return this._getProject(document)?.getWarnings(fromUri(document.uri)) ?? [];
  }

  /**
   * Finds the project holding a document, read with the unsaved text of the documents open.
   *
   * @param document - The document.
   * @returns The project, `undefined` when its `xaendar.json` lists no stylesheet of design tokens.
   */
  private _getProject({ uri }: TextDocument): DesignTokenProject | undefined {
    const config = readTokens(dirname(fromUri(uri)));
    if (!config) {
      return undefined;
    }

    const key = [config.dir, ...config.tokens].join('\0');
    let project = this._projects.get(key);
    if (!project) {
      project = new DesignTokenProject({ ...config, readUnsaved: readDocumentOverlay });
      this._projects.set(key, project);
    }

    return project;
  }
}
