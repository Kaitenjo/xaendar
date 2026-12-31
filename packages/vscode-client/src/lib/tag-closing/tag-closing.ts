import { type Disposable, type Position, Range, SnippetString, type TextDocument, type TextDocumentContentChangeEvent, type TextDocumentChangeReason, window, workspace } from 'vscode';
import { TEMPLATE_LANGUAGE } from '../constants/template-language.const';
import { findOpenElements } from './open-elements';

/**
 * What follows the `</` of a closing tag that is complete.
 */
const CLOSING_TAG_END = /^[a-z][\w:.-]*\s*>/i;

/**
 * Closes the tags of the templates as they are typed, as VS Code does in HTML: the `>` of `<div>` adds `</div>` after the
 * cursor, and `</` is completed with the name of the element left open and its `>`. The setting of VS Code,
 * `html.autoClosingTags`, turns it off here too.
 *
 * @returns What stops it.
 */
export function registerTagClosing(): Disposable {
  return workspace.onDidChangeTextDocument(({ document, contentChanges, reason }) => {
    const editor = window.activeTextEditor;
    if (document.languageId !== TEMPLATE_LANGUAGE || editor?.document !== document || !isTypedCharacter(contentChanges, reason)) {
      return;
    }

    const position = contentChanges[0].range.start.translate(0, 1);
    const snippet = contentChanges[0].text === '>' ? closeOpenedTag(document, position) : completeClosingTag(document, position);
    if (snippet && workspace.getConfiguration('html', document).get('autoClosingTags', true)) {
      editor.insertSnippet(snippet, position, { undoStopBefore: false, undoStopAfter: true });
    }
  });
}

/**
 * Tells whether a change is a `>` or a `/` typed with one cursor, not one written by an undo or over a selection.
 *
 * @param changes - The changes of the document.
 * @param reason - What made them, `undefined` for an edit.
 * @returns Whether a tag may have just been opened, or its closing one started.
 */
function isTypedCharacter(changes: readonly TextDocumentContentChangeEvent[], reason: TextDocumentChangeReason | undefined): boolean {
  return reason === undefined && changes.length === 1 && /^[>/]$/.test(changes[0].text) && changes[0].rangeLength === 0;
}

/**
 * Closes the element whose opening tag ends at the cursor.
 *
 * @param document - The template.
 * @param position - The cursor, after the `>` just typed.
 * @returns The closing tag, to write after the cursor, `undefined` in a comment, for a void element, a tag closing itself
 *   or no tag.
 */
function closeOpenedTag(document: TextDocument, position: Position): SnippetString | undefined {
  const elements = findOpenElements(document.getText(new Range(0, 0, position.line, position.character)));
  return elements?.endsWithOpeningTag ? new SnippetString().appendTabstop(0).appendText(`</${elements.names.at(-1)}>`) : undefined;
}

/**
 * Completes the closing tag started at the cursor with the innermost element left open before it.
 *
 * @param document - The template.
 * @param position - The cursor, after the `/` just typed.
 * @returns The rest of the closing tag, to write before the cursor, without the `>` when one follows already, `undefined`
 *   when the `/` starts no closing tag or makes one of an opening tag (`<div>`), in a comment, in a tag, or when no element
 *   is open.
 */
function completeClosingTag(document: TextDocument, position: Position): SnippetString | undefined {
  const { line, character } = position;
  const { text: lineText } = document.lineAt(line);
  const following = lineText.slice(character);
  if (!lineText.slice(0, character).endsWith('</') || CLOSING_TAG_END.test(following)) {
    return undefined;
  }

  const name = findOpenElements(document.getText(new Range(0, 0, line, character - 2)))?.names.at(-1);
  return name ? new SnippetString().appendText(following.startsWith('>') ? name : `${name}>`).appendTabstop(0) : undefined;
}
