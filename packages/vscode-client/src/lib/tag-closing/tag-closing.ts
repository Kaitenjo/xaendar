import { type Disposable, Range, SnippetString, type TextDocument, type TextDocumentContentChangeEvent, type TextDocumentChangeReason, window, workspace } from 'vscode';
import { TEMPLATE_LANGUAGE } from '../constants/template-language.const';

/**
 * A comment or an opening tag, with its name and, when it is complete, the `>` ending it. A `>` inside a string, the
 * parentheses of a block or of a directive, or the type arguments of a directive (`@@tip<string>`) does not end it: a tag
 * whose string or parentheses are still open takes the rest of the text. The type arguments of an interpolation
 * (`{ size<string>() }`) are not a tag.
 */
const COMMENT_OR_TAG = /<!--[^]*?(?:-->|$)|(?<!\{[^{}\n]*[\w$])<([a-z][\w:.-]*)(?:[^<>"'()]|"[^"]*"|'[^']*'|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)|(?<=[\w$])<(?:[^<>]|<[^<>]*>)*>)*(?:(>)|["'(][^]*$|$)/gi;

/**
 * The HTML elements that have no closing tag.
 */
const VOID_ELEMENT = /^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i;

/**
 * Closes the tags of the templates as they are typed, as VS Code does in HTML: the `>` of `<div>` adds `</div>` after the
 * cursor. The setting of VS Code, `html.autoClosingTags`, turns it off here too.
 *
 * @returns What stops it.
 */
export function registerTagClosing(): Disposable {
  return workspace.onDidChangeTextDocument(({ document, contentChanges, reason }) => {
    const editor = window.activeTextEditor;
    if (document.languageId !== TEMPLATE_LANGUAGE || editor?.document !== document || !isTypedTagEnd(contentChanges, reason)) {
      return;
    }

    const position = contentChanges[0].range.start.translate(0, 1);
    const tagName = findOpenedTag(document, new Range(0, 0, position.line, position.character));
    if (tagName && workspace.getConfiguration('html', document).get('autoClosingTags', true)) {
      editor.insertSnippet(new SnippetString().appendTabstop(0).appendText(`</${tagName}>`), position, { undoStopBefore: false, undoStopAfter: true });
    }
  });
}

/**
 * Tells whether a change is a `>` typed with one cursor, not one written by an undo or over a selection.
 *
 * @param changes - The changes of the document.
 * @param reason - What made them, `undefined` for an edit.
 * @returns Whether a tag may have just been opened.
 */
function isTypedTagEnd(changes: readonly TextDocumentContentChangeEvent[], reason: TextDocumentChangeReason | undefined): boolean {
  return reason === undefined && changes.length === 1 && changes[0].text === '>' && changes[0].rangeLength === 0;
}

/**
 * Finds the element whose opening tag ends where a range does.
 *
 * @param document - The template.
 * @param range - The text from its start to the `>` just typed.
 * @returns The name of the element, `undefined` in a comment, for a void element, a tag closing itself or no tag.
 */
function findOpenedTag(document: TextDocument, range: Range): string | undefined {
  const text = document.getText(range);
  const tag = [...text.matchAll(COMMENT_OR_TAG)].at(-1);
  if (!tag?.[2] || tag.index + tag[0].length < text.length || text.endsWith('/>') || VOID_ELEMENT.test(tag[1])) {
    return undefined;
  }

  return tag[1];
}
