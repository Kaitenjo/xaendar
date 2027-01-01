import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import type { ContentLayout } from '../../types/content-layout.type';
import type { TemplateFormatOptions } from '../../types/template-format-options.type';
import type { LayoutAtom } from '../../types/template-layout/layout-atom.type';
import type { LayoutBlock } from '../../types/template-layout/layout-block.type';
import type { LayoutBranch } from '../../types/template-layout/layout-branch.type';
import type { LayoutElement } from '../../types/template-layout/layout-element.type';
import type { LayoutItem } from '../../types/template-layout/layout-item.type';
import { ExpressionScanner } from '../../../models/expression-scanner/expression-scanner.model';
import { findClosing } from '../balanced-text/balanced-text.utils';
import { findContentEnd, findContentStart, isAsciiWhitespace, isNotBlank, trimAsciiWhitespace } from '../chars/chars.utils';
import { formatImportHeader } from '../import-organization/import-organization.utils';
import { parseTemplateLayout } from '../template-layout/template-layout.utils';

/**
 * The byte order mark a file may start with.
 */
const BYTE_ORDER_MARK = '\uFEFF';

/**
 * The rows of a content, as they are written.
 */
class RowBuilder {
  /**
   * The rows that are complete.
   */
  public readonly rows = new Array<string>();
  /**
   * The row being written.
   */
  public current = '';

  /**
   * Adds text to the row being written.
   *
   * @param text - The text.
   */
  public append(text: string): void {
    this.current = `${this.current}${text}`;
  }

  /**
   * Completes the row being written and starts another one, with a blank row before it if asked. Nothing is done at the
   * start of the content: what follows what opens it starts a row anyway.
   *
   * @param blank - Whether to leave a blank row.
   */
  public breakRow(blank: boolean): void {
    if (this.rows.length || this.current) {
      this.rows.push(this.current);
      if (blank) {
        this.rows.push('');
      }

      this.current = '';
    }
  }

  /**
   * Returns every row, the last one included.
   *
   * @returns The rows.
   */
  public finish(): string[] {
    this.rows.push(this.current);
    return this.rows;
  }
}

/**
 * Formats a template: indents its elements and control-flow blocks, writes the opening tags that don't fit the line one
 * item per line, writes the interpolations of the properties as `{expression}` (`{ { a: 1 } }` for an object literal) and
 * those of the text as `{ expression }`, a space after the keyword of a block (`@if (condition) {`), and its `@import` statements in a regular form.
 *
 * Only whitespace is changed: what the template renders is not. A space between two nodes written on one line, blocks
 * included, is kept, no whitespace is added around a text, the text, the expressions, the values of the attributes, the comments and the
 * content of `<pre>`, `<listing>`, `<xmp>`, `<textarea>`, `<script>` and `<style>` (their tags in any case) are kept as
 * written, except that the lines of a text are indented again.
 *
 * A comment stays on the line it is written on, wherever the lexer passes over one: in a content, before the first
 * `@import` statement, among the items of a tag (written one item per line then, the comment on the line of the item it
 * follows or on one of its own), between the branches of a block and the cases of a `@switch`. One written after what
 * opens a group (the name of a tag, the `{` of a block or of a `@switch`) goes on the first line of the group. An
 * `@import` statement holding one (among its specifiers, around its braces or its `from`) is written as it is.
 *
 * N.B. The whitespace of a text is the one laying out a template, the ASCII whitespace of HTML (`isAsciiWhitespace`,
 * `isNotBlank`), as the lexer reads it: never `\s`, `trim()` nor `trimEnd()` on a text, which take a no-break space or
 * an ideographic space, rendered by the browser, for whitespace to remove. Only an expression is trimmed as code.
 *
 * @param source - The text of the template. A byte order mark starting it is kept where it is.
 * @param options - How to format it.
 * @param registry - The extensions: their blocks are laid out as the ones of the compiler when they give the layout of
 *   their blocks (a block taking parameters between parentheses, a content between braces, the blocks following it);
 *   a template holding any other block of an extension is left as it is written.
 * @returns The formatted template, `undefined` if its layout cannot be read (e.g. a tag that is not closed, a comment
 *   written inside a name or between a keyword and its braces), so that it is left as the user wrote it.
 */
export function formatTemplate(source: string, options: TemplateFormatOptions, registry?: ExtensionRegistry): string | undefined {
  // The mark is no content of the template, as for the lexer: read as a text, it would be written as one
  const mark = source.startsWith(BYTE_ORDER_MARK) ? BYTE_ORDER_MARK : '';
  const text = source.slice(mark.length).replace(/\r\n?/g, '\n');
  const header = formatImportHeader(text);
  // What a template holds before its first statement is read as a content: the comments, which the lexer passes over,
  // and the `;` that may separate the statements, the only things a header can follow
  const prefix = text.slice(0, header ? header.start : 0);
  const before = parseTemplateLayout(prefix, registry);
  const atoms = parseTemplateLayout(text.slice(header ? header.end : 0), registry);
  if (!before || !atoms) {
    return undefined;
  }

  const body = printDocument(atoms, options);
  const first = atoms[0];
  // A blank line is kept between the header and the template
  const gap = first && isBlankText(first) && countLineBreaks(first.value) > 1 ? '\n\n' : '\n';
  const formatted = header ? `${printHeaderPrefix(prefix, before, options)}${header.text}${body ? `${gap}${body}` : ''}\n` : (body ? `${body}\n` : '');
  return `${mark}${source.includes('\r\n') ? formatted.replace(/\n/g, '\r\n') : formatted}`;
}

/**
 * Writes the content of a template, or of what precedes its header, at the start of its lines.
 *
 * @param atoms - The content.
 * @param options - How to format the template.
 * @returns The text of the content, without whitespace around it.
 */
function printDocument(atoms: readonly LayoutAtom[], options: TemplateFormatOptions): string {
  return trimAsciiWhitespace(joinRows(printContent(atoms, 0, 0, options, true).rows, 0, options));
}

/**
 * Writes what a template holds before its first `@import` statement, as a content is written: what is on the line of
 * the statement stays there, and a blank line before the statement is kept.
 *
 * @param prefix - The text before the first statement.
 * @param atoms - The layout of that text.
 * @param options - How to format the template.
 * @returns The text to write before the header, with what separates it from the header; empty if only whitespace
 *   precedes the header.
 */
function printHeaderPrefix(prefix: string, atoms: readonly LayoutAtom[], options: TemplateFormatOptions): string {
  const end = findContentEnd(prefix);
  if (!end) {
    return '';
  }

  const lineBreaks = countLineBreaks(prefix.slice(end));
  return `${printDocument(atoms, options)}${lineBreaks > 1 ? '\n\n' : lineBreaks ? '\n' : prefix.slice(end)}`;
}

/**
 * Counts the line breaks of a text.
 *
 * @param text - The text.
 * @returns The number of line breaks.
 */
function countLineBreaks(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    count += text[i] === '\n' ? 1 : 0;
  }

  return count;
}

/**
 * Writes the indentation of a level.
 *
 * @param level - The level.
 * @param options - How to format the template.
 * @returns The indentation.
 */
function pad(level: number, options: TemplateFormatOptions): string {
  return options.indent.repeat(level);
}

/**
 * Joins the rows of a content, indenting every row but the first and leaving the blank ones empty.
 *
 * @param rows - The rows.
 * @param level - The level the rows are indented at.
 * @param options - How to format the template.
 * @returns The text of the rows.
 */
function joinRows(rows: readonly string[], level: number, options: TemplateFormatOptions): string {
  const indentation = pad(level, options);
  return rows.map((row, index) => (index && row ? `${indentation}${row}` : row)).join('\n');
}

/**
 * Tells whether a text holds nothing but the whitespace laying out a template, spaces and line breaks, which the lexer
 * drops between two nodes: a no-break space is content.
 *
 * @param text - The text.
 * @returns `true` if the text is blank.
 */
function isBlank(text: string): boolean {
  return !isNotBlank(text);
}

/**
 * Tells whether an atom is a text made of nothing but whitespace.
 *
 * @param atom - The atom.
 * @returns `true` for a blank text.
 */
function isBlankText(atom: LayoutAtom): atom is Extract<LayoutAtom, { kind: 'text' }> {
  return atom.kind === 'text' && isBlank(atom.value);
}

/**
 * Tells whether an atom is a node that starts on a line of its own: an element, a block, the render of a template or a
 * `@let`.
 *
 * @param atom - The atom, if any.
 * @returns `true` for an element, a block, a `@render` and a `@let`.
 */
function isStructure(atom: LayoutAtom | undefined): boolean {
  return atom?.kind === 'element' || atom?.kind === 'block' || atom?.kind === 'render' || atom?.kind === 'let';
}

/**
 * Tells whether a line break can be written between two atoms where there is none. Between an element or block and
 * another node, a line break is never rendered: it is when there is text, so none is added next to it.
 *
 * @param previous - The atom before.
 * @param current - The atom after.
 * @returns `true` if the atoms are two nodes, at least one being an element or a block.
 */
function breaksBetween(previous: LayoutAtom, current: LayoutAtom): boolean {
  return isNodeAtom(previous) && isNodeAtom(current) && (isStructure(previous) || isStructure(current));
}

/**
 * Tells whether the whitespace between two nodes can be replaced by a line break, unless it is rendered (see
 * {@link rendersWhitespace}): an element or block that follows another node (or starts the content) is on a line of its
 * own, so the space written before it goes, unlike the one before an interpolation, which is kept. Whitespace at an end of
 * the content goes too. Nothing is moved next to a comment, whose position among the nodes is part of what the user wrote.
 * A text is never separated from the element that follows it.
 *
 * @param previous - The atom before, if any.
 * @param next - The atom after, if any.
 * @returns `true` if the whitespace is replaced by a line break.
 */
function isDropped(previous: LayoutAtom | undefined, next: LayoutAtom | undefined): boolean {
  return previous?.kind !== 'comment' && next?.kind !== 'comment' && (!previous || !next || isStructure(next));
}

/**
 * Tells whether the whitespace between two nodes is rendered, as the lexer keeps it (`separatesNodes` of `lexText`):
 * written on one line between two nodes rendering something (see {@link isRendered}), the one before it not a void element
 * written without `/>`. Such whitespace stays as it is, on the line of the nodes around it.
 *
 * @param previous - The atom before, if any.
 * @param value - The whitespace.
 * @param next - The atom after, if any.
 * @returns `true` if the whitespace is rendered.
 */
function rendersWhitespace(previous: LayoutAtom | undefined, value: string, next: LayoutAtom | undefined): boolean {
  return !countLineBreaks(value) && isRendered(previous) && isRendered(next)
    && (previous.kind !== 'element' || previous.selfClosing || previous.children !== undefined || previous.raw !== undefined);
}

/**
 * Tells whether an atom is a node that renders something where it is written: an interpolation, an element, a block or a
 * `@render`, not a `@let`.
 *
 * @param atom - The atom, if any.
 * @returns `true` for a node that renders something.
 */
function isRendered(atom: LayoutAtom | undefined): atom is Exclude<LayoutAtom, { kind: 'text' | 'comment' | 'let' }> {
  return atom?.kind === 'interpolation' || atom?.kind === 'element' || atom?.kind === 'block' || atom?.kind === 'render';
}

/**
 * Writes the interpolation of a property: its expression between braces, without spaces around it, unless it starts with
 * an object literal: `{ { tab: null } }`, which would otherwise read as the double braces of other frameworks. A value is
 * an interpolation only when its brace is its first character, as the lexer reads it: one written after whitespace,
 * `" {x} "`, is a static text, left as it is.
 *
 * @param value - The value of the attribute, as written between the quotes.
 * @returns The value, with the spaces around the expression set if the value is an interpolation.
 */
function formatPropertyValue(value: string): string {
  if (!value.startsWith('{') || findClosing(value, 0) !== value.length - 1) {
    return value;
  }

  const expression = trimExpression(value.slice(1, -1));
  return expression.startsWith('{') ? `{ ${expression} }` : `{${expression}}`;
}

/**
 * Trims an expression, or the types of a declaration, written before what closes it (`}`, `)`, `;`): one ending with a
 * line comment keeps a line break after it, which would otherwise make a comment of what closes it. Only a line comment
 * leaves the scan of a template that parses outside of code.
 *
 * @param expression - The expression, as written.
 * @returns The expression without the spaces around it, followed by a line break when it ends with a line comment.
 */
function trimExpression(expression: string): string {
  const trimmed = expression.trim();
  const scanner = new ExpressionScanner();
  scanner.readText(trimmed);
  return scanner.isCode ? trimmed : `${trimmed}\n`;
}

/**
 * Writes a quoted value, with the quote that doesn't appear in it.
 *
 * @param value - The value.
 * @returns The value between quotes.
 */
function quote(value: string): string {
  return value.includes('"') ? `'${value}'` : `"${value}"`;
}

/**
 * Tells whether an item has the ones written with it go one per line: a conditional binding, written on several
 * lines, a comment, which stays on the line it is written on, or a directive holding one of them.
 *
 * @param item - The item.
 * @returns `true` for an item written with one item per line.
 */
function isMultiline(item: LayoutItem): boolean {
  return item.kind === 'block' || item.kind === 'comment' || (item.kind === 'directive' && !!item.items?.some(isMultiline));
}

/**
 * Writes an item of an opening tag or of the parentheses of a directive.
 *
 * @param item - The item.
 * @param level - The level the item is written at, which the lines after its first one are indented at.
 * @param options - How to format the template.
 * @returns The text of the item, whose first line is not indented.
 */
function printItem(item: LayoutItem, level: number, options: TemplateFormatOptions): string {
  switch (item.kind) {
    case 'ref':
      return `#${item.name}`;

    case 'declaration':
      return `${item.name}(${trimExpression(item.parameters)})`;

    case 'attribute':
      return item.value === undefined ? item.name : `${item.name}=${quote(formatPropertyValue(item.value))}`;

    case 'event':
      return `(${item.name})=${quote(item.value)}`;

    case 'comment':
      return item.value;

    case 'directive': {
      const typeArguments = item.typeArguments === undefined ? '' : `<${trimExpression(item.typeArguments)}>`;
      return `${item.prefix}${item.name}${typeArguments}${item.items ? `(${printItems(item.items, level, options, ')')}` : ''}`;
    }

    default:
      return printBlock(item, level, options, (items, bodyLevel) => printItems(items, bodyLevel - 1, options, '}'));
  }
}

/**
 * Writes the items between the parentheses of a directive or the braces of a conditional binding, up to what closes
 * them: on one line, or one per line when one of them is written on several or is a comment.
 *
 * @param items - The items.
 * @param level - The level the group is written at.
 * @param options - How to format the template.
 * @param closer - What closes the group, written after the items.
 * @returns The text of the items and what closes them.
 */
function printItems(items: readonly LayoutItem[], level: number, options: TemplateFormatOptions, closer: ')' | '}'): string {
  if (closer === ')' && !items.some(isMultiline)) {
    return `${items.map(item => printItem(item, level, options)).join(' ')})`;
  }

  return `${printRows(items, level + 1, options)}\n${pad(level, options)}${closer}`;
}

/**
 * Writes items one per line, each after a line break and its indentation. A comment written on the line of what
 * precedes it stays there, after the spaces written between them: nothing is moved next to a comment, which tells
 * about the line it is on.
 *
 * @param items - The items, or the comments written before a branch of a block.
 * @param level - The level the items are written at.
 * @param options - How to format the template.
 * @returns The text of the items, starting with what separates the first one from what precedes it.
 */
function printRows(items: readonly LayoutItem[], level: number, options: TemplateFormatOptions): string {
  return items.map(item => `${item.kind === 'comment' && item.gap !== undefined ? item.gap : `\n${pad(level, options)}`}${printItem(item, level, options)}`).join('');
}

/**
 * Writes the header of a branch of a block: `@if (condition)`, `@else`, or the whole `@default never;`.
 *
 * @param branch - The branch.
 * @returns The header.
 */
function printBranchHeader<Body>(branch: LayoutBranch<Body>): string {
  return branch.never ? '@default never;' : `@${branch.keyword}${branch.condition === undefined ? '' : ` (${trimExpression(branch.condition)})`}`;
}

/**
 * Writes a control-flow block: its `{` after the header on the same line, its content indented, its `}` indented like
 * its keyword, the `@else` branches on the line of the `}` before them, the cases of a `@switch` one per line. The
 * comments written between its branches stay where they are: on the line of what precedes them or on one of their own,
 * the branch after them on a new line if it is written on one.
 *
 * @param block - The block.
 * @param level - The level the block is written at.
 * @param options - How to format the template.
 * @param printBody - Writes what the braces of a branch hold, up to its `}`, given the level of its content.
 * @returns The text of the block, whose first line is not indented.
 */
function printBlock<Body>(block: LayoutBlock<Body>, level: number, options: TemplateFormatOptions, printBody: (body: Body, bodyLevel: number) => string): string {
  // Only a @switch, or a block of an extension holding only its branches, is on an expression: its branches one per line
  if (block.expression !== undefined) {
    const cases = block.branches.map(branch => `${printRows(branch.comments ?? [], level + 1, options)}\n${pad(level + 1, options)}${printBranch(branch, level + 1, printBody)}`).join('');
    return `@${block.keyword} (${trimExpression(block.expression)}) {${cases}${printRows(block.trailingComments ?? [], level + 1, options)}\n${pad(level, options)}}`;
  }

  return block.branches.map((branch, index) => {
    const separator = index ? `${printRows(branch.comments ?? [], level, options)}${branch.newLine ? `\n${pad(level, options)}` : ' '}` : '';
    return `${separator}${printBranch(branch, level, printBody)}`;
  }).join('');
}

/**
 * Writes the content of a block: indented, between line breaks, up to the `}`.
 *
 * @param atoms - The content.
 * @param level - The level of the content.
 * @param options - How to format the template.
 * @returns The text between the `{` and the `}`, the `}` included.
 */
function printBlockBody(atoms: readonly LayoutAtom[], level: number, options: TemplateFormatOptions): string {
  if (atoms.every(isBlankText)) {
    return `\n${pad(level - 1, options)}}`;
  }

  const layout = printContent(atoms, level, level * options.indentWidth, options, true);
  return `${layout.leadingBreak ? `\n${pad(level, options)}` : ''}${joinRows(layout.rows, level, options)}${layout.trailingBreak ? `\n${pad(level - 1, options)}` : ''}}`;
}

/**
 * Writes the opening tag of an element:
 * - on one line if it fits the width and has no conditional binding nor comment;
 * - otherwise, if it has neither, the items fill the lines up to the width, the next ones indented one level deeper,
 *   with the `>` or `/>` at the end of the last line;
 * - with a conditional binding or a comment, one item per line, with the `>` or `/>` on a line of its own.
 *
 * @param element - The element.
 * @param level - The level of the element.
 * @param column - The column the tag starts at.
 * @param options - How to format the template.
 * @returns The text of the tag, whether it is written on several lines, and the column its last line ends at.
 */
function printOpeningTag(element: LayoutElement, level: number, column: number, options: TemplateFormatOptions): { text: string, multiline: boolean, endColumn: number } {
  const name = element.typeArguments === undefined ? `<${element.name}` : `<${element.name}(${trimExpression(element.typeArguments)})`;
  if (element.items.some(isMultiline)) {
    const rows = printRows(element.items, level + 1, options);
    return { text: `${name}${rows}\n${pad(level, options)}${element.selfClosing ? '/>' : '>'}`, multiline: true, endColumn: options.indentWidth * level + 1 };
  }

  const items = element.items.map(item => printItem(item, level + 1, options));
  const closer = element.selfClosing ? ' />' : '>';
  const flat = `${name}${items.map(item => ` ${item}`).join('')}${closer}`;
  if (!element.items.length || column + flat.length <= options.printWidth) {
    return { text: flat, multiline: false, endColumn: column + flat.length };
  }

  const rows = [name];
  let width = column + rows[0].length;
  for (let i = 0; i < items.length; i++) {
    const reserved = i === items.length - 1 ? closer.length : 0;
    if (width + 1 + items[i].length + reserved <= options.printWidth) {
      rows[rows.length - 1] = `${rows[rows.length - 1]} ${items[i]}`;
      width += 1 + items[i].length;
    } else {
      rows.push(`${pad(level + 1, options)}${items[i]}`);
      width = options.indentWidth * (level + 1) + items[i].length;
    }
  }

  rows[rows.length - 1] = `${rows[rows.length - 1]}${closer}`;
  return { text: rows.join('\n'), multiline: true, endColumn: width + closer.length };
}

/**
 * Writes an element, with its content.
 *
 * @param element - The element.
 * @param level - The level of the element.
 * @param column - The column the element starts at.
 * @param options - How to format the template.
 * @returns The text of the element, whose first line is not indented.
 */
function printElement(element: LayoutElement, level: number, column: number, options: TemplateFormatOptions): string {
  const opening = printOpeningTag(element, level, column, options);
  const closing = `</${element.closingName ?? element.name}>`;
  if (element.raw !== undefined) {
    return `${opening.text}${element.raw}${closing}`;
  }

  const children = element.children;
  if (!children) {
    return opening.text;
  }

  if (children.every(isBlankText)) {
    const whitespace = children.map(child => child.value).join('');
    return `${opening.text}${whitespace.includes('\n') ? `\n${pad(level, options)}` : whitespace}${closing}`;
  }

  const openingEnd = opening.endColumn;
  const layout = printContent(children, level + 1, openingEnd, options, false);
  let { rows, leadingBreak, trailingBreak } = layout;

  // A content that doesn't fit the line, or follows a tag written on several lines, goes on lines of its own if that changes nothing
  const isSingleLine = !leadingBreak && !trailingBreak && rows.length === 1 && !rows[0].includes('\n');
  if (isSingleLine && layout.canBreakStart && layout.canBreakEnd && (opening.multiline || openingEnd + rows[0].length + closing.length > options.printWidth)) {
    rows = [trimAsciiWhitespace(rows[0])];
    leadingBreak = true;
    trailingBreak = true;
  }

  return `${opening.text}${leadingBreak ? `\n${pad(level + 1, options)}` : ''}${joinRows(rows, level + 1, options)}${trailingBreak ? `\n${pad(level, options)}` : ''}${closing}`;
}

/**
 * Tells whether the content starts on a new line after what opens it, or ends on a new line before what closes it.
 *
 * @param atom - The first atom of the content, or the last one.
 * @param stack - Whether the content holds elements or blocks, which are written one per line.
 * @param edge - Which end of the content the atom is at.
 * @returns `true` if the content breaks there.
 */
function breaksAtEdge(atom: LayoutAtom | undefined, stack: boolean, edge: 'start' | 'end'): boolean {
  switch (atom?.kind) {
    case undefined:
    case 'comment':
      return false;

    case 'text':
      return isBlank(atom.value) ? stack || atom.value.includes('\n') : edgeWhitespace(atom.value, edge).includes('\n');

    default:
      return stack;
  }
}

/**
 * Tells whether a line break can be written at an end of a content without changing what is rendered: there is
 * only whitespace or an interpolation there.
 *
 * @param atom - The first atom of the content, or the last one.
 * @param edge - Which end of the content the atom is at.
 * @returns `true` if a line break can be written there.
 */
function canBreakAtEdge(atom: LayoutAtom | undefined, edge: 'start' | 'end'): boolean {
  if (atom?.kind === 'interpolation') {
    return true;
  }

  return atom?.kind === 'text' && (isBlank(atom.value) || isAsciiWhitespace(atom.value.charCodeAt(edge === 'start' ? 0 : atom.value.length - 1)));
}

/**
 * Returns the whitespace a text starts or ends with.
 *
 * @param value - The text, which is not blank.
 * @param edge - Which end of the text to read.
 * @returns The whitespace laying out the text at that end, empty if its content starts or ends there.
 */
function edgeWhitespace(value: string, edge: 'start' | 'end'): string {
  return edge === 'start' ? value.slice(0, findContentStart(value)) : value.slice(findContentEnd(value));
}

/**
 * Writes the content of an element, of a block or of the template in rows.
 *
 * Between two nodes, a line break is written where there is no space rendered: a text is never separated from what is
 * next to it. The lines of a text are indented again, and its blank lines kept up to one.
 *
 * @param atoms - The content.
 * @param level - The level of the content.
 * @param firstColumn - The column the first row starts at, when the content doesn't start on a new line.
 * @param options - How to format the template.
 * @param forceStack - Whether to write the content as if it held elements: every node on its own line.
 * @returns The rows and how they are laid out.
 */
function printContent(atoms: readonly LayoutAtom[], level: number, firstColumn: number, options: TemplateFormatOptions, forceStack: boolean): ContentLayout {
  const stack = forceStack || atoms.some(isStructure);
  const leadingBreak = breaksAtEdge(atoms[0], stack, 'start');
  const trailingBreak = breaksAtEdge(atoms[atoms.length - 1], stack, 'end');
  const builder = new RowBuilder();
  const last = atoms.length - 1;
  const rowColumn = level * options.indentWidth;

  for (let i = 0; i < atoms.length; i++) {
    const atom = atoms[i];
    if (i && stack && breaksBetween(atoms[i - 1], atom)) {
      builder.breakRow(false);
    }

    switch (atom.kind) {
      case 'text':
        printText(atom.value, { builder, isFirst: i === 0, isLast: i === last, breakable: stack && isDropped(atoms[i - 1], atoms[i + 1]) && !rendersWhitespace(atoms[i - 1], atom.value, atoms[i + 1]), atBrokenEdge: (i === 0 && leadingBreak) || (i === last && trailingBreak) });
        break;

      case 'interpolation':
        builder.append(atom.expression.trim() ? `{ ${trimExpression(atom.expression)} }` : `{${atom.expression}}`);
        break;

      case 'comment':
        builder.append(atom.value);
        break;

      case 'element':
        builder.append(printElement(atom, level, currentColumn(builder, leadingBreak ? rowColumn : firstColumn, rowColumn), options));
        break;

      case 'render':
        builder.append(`@render ${atom.callee}(${trimExpression(atom.args)})`);
        break;

      case 'let':
        builder.append(`@let ${atom.name} = ${trimExpression(atom.value)};`);
        break;

      default:
        builder.append(printBlock(atom, level, options, (body, bodyLevel) => printBlockBody(body, bodyLevel, options)));
    }
  }

  return { rows: builder.finish(), leadingBreak, trailingBreak, canBreakStart: canBreakAtEdge(atoms[0], 'start'), canBreakEnd: canBreakAtEdge(atoms[last], 'end') };
}

/**
 * Writes a text in the rows of its content: its lines indented again, no whitespace added around it.
 *
 * @param value - The text as written.
 * @param context - Where the text is written, and whether it is at an end of its content or between two nodes where a line
 *   break can replace its whitespace (when it is blank), or at an end of its content where a line break is written, which
 *   replaces its whitespace (when it is blank), e.g. the spaces between the `{` of a block and a comment.
 */
function printText(value: string, context: { builder: RowBuilder, isFirst: boolean, isLast: boolean, breakable: boolean, atBrokenEdge: boolean }): void {
  const { builder, isFirst, isLast, breakable, atBrokenEdge } = context;
  if (isBlank(value)) {
    const lineBreaks = countLineBreaks(value);
    if (lineBreaks) {
      // The line break after the last atom, or before the first one, is written by the element or block
      if (!isLast) {
        builder.breakRow(lineBreaks > 1);
      }
    } else if (breakable) {
      if (!isFirst && !isLast) {
        builder.breakRow(false);
      }
    } else if (!atBrokenEdge) {
      builder.append(value);
    }

    return;
  }

  const leading = edgeWhitespace(value, 'start');
  const trailing = edgeWhitespace(value, 'end');
  const lines = value.slice(leading.length, value.length - trailing.length).split('\n');

  if (countLineBreaks(leading)) {
    builder.breakRow(countLineBreaks(leading) > 1);
  } else {
    builder.append(leading);
  }

  builder.append(lines[0].slice(0, findContentEnd(lines[0])));
  let blank = false;
  for (let i = 1; i < lines.length; i++) {
    const line = trimAsciiWhitespace(lines[i]);
    if (line) {
      builder.breakRow(blank);
      builder.append(line);
      blank = false;
    } else {
      blank = true;
    }
  }

  if (countLineBreaks(trailing)) {
    if (!isLast) {
      builder.breakRow(countLineBreaks(trailing) > 1);
    }
  } else {
    builder.append(trailing);
  }
}

/**
 * Tells whether an atom is a node: neither a text nor a comment.
 *
 * @param atom - The atom.
 * @returns `true` for a node.
 */
function isNodeAtom(atom: LayoutAtom): boolean {
  return atom.kind !== 'text' && atom.kind !== 'comment';
}

/**
 * Writes a branch of a control-flow block: its header, then, when it has a body, its `{` and what its braces hold.
 *
 * @param branch - The branch.
 * @param level - The level the branch is written at.
 * @param printBody - Writes what the braces of a branch hold, up to its `}`, given the level of its content.
 * @returns The text of the branch.
 */
function printBranch<Body>(branch: LayoutBranch<Body>, level: number, printBody: (body: Body, bodyLevel: number) => string): string {
  return branch.body === undefined
    ? printBranchHeader(branch)
    : `${printBranchHeader(branch)} {${printBody(branch.body, level + 1)}`;
}

/**
 * Tells the column the text of a content written so far ends at.
 *
 * @param builder - The rows of the content written so far.
 * @param firstRowColumn - The column the first row starts at.
 * @param rowColumn - The column the other rows start at.
 * @returns The column.
 */
function currentColumn(builder: RowBuilder, firstRowColumn: number, rowColumn: number): number {
  const lineBreak = builder.current.lastIndexOf('\n');
  if (lineBreak !== -1) {
    return builder.current.length - lineBreak - 1;
  }

  return (builder.rows.length ? rowColumn : firstRowColumn) + builder.current.length;
}
