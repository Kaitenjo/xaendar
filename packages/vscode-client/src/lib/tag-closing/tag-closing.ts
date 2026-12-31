import { type Disposable, type Position, Range, SnippetString, type TextDocument, type TextDocumentContentChangeEvent, type TextDocumentChangeReason, window, workspace } from 'vscode';
import { TEMPLATE_LANGUAGE } from '../constants/template-language.const';

/**
 * A comment, a closing tag, with its name, or an opening tag, with its name and, when it is complete, the `>` ending it. A
 * `>` inside a string, the parentheses of a block or of a directive, the type arguments of a directive (`@@tip<string>`) or
 * the square brackets of a class binding (`class.[&>p]:mt-4`), which end at a whitespace when nothing closes them, does not
 * end it: a tag whose string, parentheses or brackets are still open takes the rest of the text. The type arguments of an
 * interpolation (`{ size<string>() }`) are not a tag.
 */
const COMMENT_OR_TAG = /<!--[^]*?(?:-->|$)|<\/(?<closed>[a-z][\w:.-]*)|(?<!\{[^{}\n]*[\w$])<(?<opened>[a-z][\w:.-]*)(?:[^<>"'()[]|\[(?:[^\s"<[\]]|\[[^\s"<[\]]*\])*(?:\]|(?![^\s"<]))|"[^"]*"|'[^']*'|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)|(?<=[\w$])<(?:[^<>]|<[^<>]*>)*>)*(?:(?<end>>)|["'(][^]*$|$)/gi;

/**
 * What follows the `</` of a closing tag that is complete.
 */
const CLOSING_TAG_END = /^[a-z][\w:.-]*\s*>/i;

/**
 * The HTML elements that have no closing tag.
 */
const VOID_ELEMENT = /^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i;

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
  const text = document.getText(new Range(0, 0, position.line, position.character));
  const tag = [...text.matchAll(COMMENT_OR_TAG)].at(-1);
  const name = tag && tag.index + tag[0].length === text.length && getOpenedElement(tag);
  return name ? new SnippetString().appendTabstop(0).appendText(`</${name}>`) : undefined;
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

  const text = document.getText(new Range(0, 0, line, character - 2));
  const elements = new Array<string>();
  for (const tag of text.matchAll(COMMENT_OR_TAG)) {
    const { closed, end } = tag.groups!;
    if (closed) {
      // An element of a scope (`<legacy:acme-card>`) can be closed by its name alone
      const index = elements.findLastIndex(name => name === closed || name.endsWith(`:${closed}`));
      elements.length = index < 0 ? elements.length : index;
    } else if (!end && tag.index + tag[0].length === text.length && !/^<!--[^]*-->$/.test(tag[0])) {
      return undefined;
    } else {
      const name = getOpenedElement(tag);
      if (name) {
        elements.push(name);
      }
    }
  }

  const name = elements.at(-1);
  return name ? new SnippetString().appendText(following.startsWith('>') ? name : `${name}>`).appendTabstop(0) : undefined;
}

/**
 * Tells which element a tag opens.
 *
 * @param tag - The tag, or the comment, found by {@link COMMENT_OR_TAG}.
 * @returns The name of the element, `undefined` for a comment, a tag without its `>`, one closing itself or a void element.
 */
function getOpenedElement(tag: RegExpExecArray): string | undefined {
  const { opened, end } = tag.groups!;
  return end && !tag[0].endsWith('/>') && !VOID_ELEMENT.test(opened) ? opened : undefined;
}
