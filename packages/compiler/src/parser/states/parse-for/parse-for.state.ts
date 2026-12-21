import { slice } from '@xaendar/common';
import { NoArgsFunction } from '@xaendar/types';
import { TokenType } from '../../../lexer/types/token-type.enum';
import type { EmptyToken } from '../../../lexer/types/tokens/empty-token.type';
import { ForToken } from '../../../lexer/types/tokens/for-token.type';
import { splitTopLevel } from '../../../lexer/utils/balanced-text/balanced-text.utils';
import type { Span } from '../../../types/span.type';
import { ParserCursor } from '../../models/parser-cursor/parser-cursor.model';
import { ASTNode } from '../../types/ast.type';
import { ForExpression } from '../../types/for-expression.type';
import type { ForSection } from '../../types/for-section.type';
import type { MaybeASTNodeWithSpan } from '../../types/maybe-ast-node-with-span.type';
import { ASTNodeType } from '../../types/node.enum';
import type { EmptyNode } from '../../types/nodes/empty-node.type';
import { ForImplicitVariables } from '../../types/nodes/for-implicit-variables.type';
import { ForNode } from '../../types/nodes/for-node.type';
import { validateExpression } from '../../utils/expression-validator/expression-validator';
import { FOR_IMPLICIT_VARIABLES } from '../../utils/for-variables/for-variables.utils';
import { findReservedName, isValidIdentifier } from '../../utils/identifier/identifier.utils';
import { describeDuplicate } from '../../utils/scope-declarations/scope-declarations.utils';
import { parseBlockChildren } from '../parse-block-children/parse-block-children.state';

/**
 * The item alias of a `@for` with the `of` following it, between whitespace (spaces, tabs or line breaks): a first word
 * holding no quote and no group, so that an `of` inside the iterable of a `@for` without alias, as in
 * `range("a of b")`, is not read as one.
 */
const ITEM_ALIAS = /^([^\s'"`([{]+)\s+of\s/;

/**
 * The `track` keyword starting the second section of a `@for`, followed by whitespace (spaces, tabs or line breaks).
 */
const TRACK_KEYWORD = /^track\s/;

/**
 * Parses a `@for` directive, consuming the FOR token, the CONDITION token,
 * the BLOCK_OPEN token, and all child nodes until BLOCK_CLOSE, then the `@empty { … }` following the block, if any,
 * rendered while there are no items.
 *
 * @param cursor - Parser cursor positioned at the FOR token.
 * @param parseNode - Parser function for recursive child parsing.
 * @param _token - The FOR token (consumed for position advancement).
 * @returns The parsed `ForNode`.
 * @throws When the `@empty` declares parameters.
 */
export function parseForControlFlow(cursor: ParserCursor, parseNode: NoArgsFunction<ASTNode | undefined>, _token: ForToken): MaybeASTNodeWithSpan<ForNode> {
  // consume FOR
  cursor.advance();

  const conditionToken = cursor.peek();
  if (conditionToken.type !== TokenType.CONDITION) {
    throw `Expected CONDITION after FOR, got ${TokenType[conditionToken.type]}`;
  }
  const expression = parseForExpression(conditionToken.parts[0], cursor.findConditionSpan(conditionToken).start);

  // consume CONDITION and BLOCK_OPEN
  cursor.advance(2);

  const children = parseBlockChildren(cursor, parseNode);
  let empty: EmptyNode | null = null;
  const next = cursor.peek();
  if (next.type === TokenType.EMPTY) {
    // consume the keyword
    cursor.advance();
    const parameters = cursor.peek();
    if (parameters.type === TokenType.CONDITION) {
      throw new Error('@empty takes no parameters: it is rendered while the @for has no items', { cause: cursor.findConditionSpan(parameters) });
    }

    // consume BLOCK_OPEN
    cursor.advance();
    const emptyChildren = parseBlockChildren(cursor, parseNode);
    empty = { type: ASTNodeType.Empty, children: emptyChildren, span: { start: next.span.start, end: cursor.getCurrentToken().value.span.end } };
  }

  return { type: ASTNodeType.For, ...expression, children, empty };
}

/**
 * Rejects an `@empty` block not following the block of a `@for`.
 *
 * @param _cursor - Unused parser cursor.
 * @param _parseNode - Unused.
 * @param token - The keyword of the block.
 * @throws Always.
 */
export function parseOrphanEmpty(_cursor: ParserCursor, _parseNode: NoArgsFunction<ASTNode | undefined>, token: EmptyToken): never {
  throw new Error('@empty must follow the block of a @for', { cause: token.span });
}

/**
 * Parses the body of an `@for` block into a structured {@link ForExpression}.
 *
 * The expected format is:
 * ```
 * [item of ]iterable[; track expr][; alias = $implicit, ...]
 * ```
 *
 * The iterable is either an array or a number `n`, iterated as `0, 1, ..., n - 1`.
 * The `item of` part is optional: without it the loop declares no item alias and
 * only the implicit variables are available (e.g. `@for (10; track $index)`).
 * The `track` part is optional too: it defaults to the item alias or, when there
 * is none, to `$index` (or its alias).
 *
 * @param source - The raw string content of the `@for(...)` expression.
 * @param offset - The offset of `source` in the template, used for the spans of the expression parts.
 * @returns A {@link ForExpression} object.
 * @throws When `source` is not a valid `@for` expression.
 */
export function parseForExpression(source: string, offset = 0): ForExpression {
  // The sections are separated by the `;` outside of the groups and of the literals; the one after the last `;` may be empty
  const sections = splitTopLevel(source, ';').map(({ text, start }): ForSection => ({ text, offset: offset + start }));
  if (!sections[sections.length - 1].text) {
    sections.pop();
  }

  if (sections.length < 1) {
    throw '@for requires at least one of these forms: "item of items()" or "numberItems()".';
  }

  // A fourth section would be ignored, its aliases with it
  if (sections.length > 3) {
    throw '@for has at most three sections, separated by ";": write its aliases in the third one, separated by ",", e.g. \'i = $index, c = $count\'.';
  }

  // ---- Section 1: "item of items" or "items" ----
  const { text: iterSection, offset: iterOffset } = sections[0];
  const aliasMatch = ITEM_ALIAS.exec(iterSection);

  let itemAlias: string | undefined;
  let itemAliasSpan: Span | undefined;
  let iterable: ForSection = { text: iterSection, offset: iterOffset };

  if (aliasMatch) {
    const [declaration, alias] = aliasMatch;
    itemAlias = alias;
    itemAliasSpan = { start: iterOffset, end: iterOffset + itemAlias.length };
    iterable = trimSection({ text: iterSection.slice(declaration.length), offset: iterOffset + declaration.length });

    if (!isValidIdentifier(itemAlias)) {
      throw `'${itemAlias}' is not a valid item alias.`;
    }

    const reserved = findReservedName(itemAlias, 'item');
    if (reserved) {
      throw reserved;
    }
  }

  // Validate the iterable as a JS expression.
  const iterValidation = validateExpression(iterable.text, iterable.offset);

  // ---- Section 2 (optional): "i = $index, l = $last" ----
  // Parsed before the track section, whose fallback may depend on the `$index` alias.
  const implicitAliases = new Map<ForImplicitVariables, string>;
  const implicitAliasSpans = new Map<ForImplicitVariables, Span>;

  if (sections.length >= 3 && sections[2] !== undefined) {
    parseImplicitAliases(sections[2], implicitAliases, implicitAliasSpans);
  }

  assertUniqueForVariables(itemAlias, itemAliasSpan, implicitAliases, implicitAliasSpans);

  // ---- Section 3 (optional): "track item.id" ----
  // Without it the loop tracks by the value of the item, or of the index when there is no item alias.
  const trackSection = sections[1];
  let trackSource = itemAlias ?? implicitAliases.get('$index') ?? '$index';
  // The default track expression is not written in the template, so it has no offset
  let trackOffset: number | undefined;

  if (trackSection?.text) {
    if (!TRACK_KEYWORD.test(trackSection.text)) {
      throw 'Second section of @for must start with "track".';
    }

    const track = trimSection({ text: trackSection.text.slice(5), offset: trackSection.offset + 5 });
    trackSource = track.text;
    trackOffset = track.offset;
  }

  const trackValidation = validateExpression(trackSource, trackOffset);

  return {
    itemAlias,
    itemAliasSpan,
    iterableExpression: iterValidation.node,
    iterableSource: iterable.text,
    trackExpression: trackValidation.node,
    trackSource,
    implicitAliases,
    implicitAliasSpans
  };
}

/**
 * Parses the optional third section of an `@for` expression, which declares
 * aliases for implicit loop variables (e.g. `i = $index, l = $last, isEven = $even`).
 *
 * Valid entries are comma-separated pairs in the form `alias = $implicit`.
 *
 * @param section - The trimmed alias-declarations section (everything after the second `;`).
 * @param out - Map to populate with `implicit-variable → alias` entries.
 * @param spans - Map to populate with `implicit-variable → span of the alias` entries.
 * @throws When an entry is not a valid alias declaration.
 */
function parseImplicitAliases({ text, offset }: ForSection, out: Map<ForImplicitVariables, string>, spans: Map<ForImplicitVariables, Span>): void {
  const entries = splitTopLevel(text);
  const IMPLICIT_VARIABLES = new Set<string>(FOR_IMPLICIT_VARIABLES);

  for (let i = 0; i < entries.length; i++) {
    const { text: trimmed, start } = entries[i];
    const trimmedOffset = offset + start;

    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) {
      throw `Invalid alias declaration '${trimmed}'. Expected 'alias = $implicit', e.g. 'i = $index'.`;
    }

    const isImplicitVariable = (value: string): value is ForImplicitVariables => IMPLICIT_VARIABLES.has(value);

    const implicit = slice(trimmed, eqIndex + 1).trim();
    if (!isImplicitVariable(implicit)) {
      throw `'${implicit}' is not a known implicit variable. Known variables: ${[...IMPLICIT_VARIABLES].join(', ')}.`;
    }

    const alias = slice(trimmed, 0, eqIndex).trim();
    if (!isValidIdentifier(alias)) {
      throw `'${alias}' is not a valid alias identifier.`;
    }

    const reserved = findReservedName(alias, `alias of ${implicit}`);
    if (reserved) {
      throw reserved;
    }

    if (out.has(implicit)) {
      throw `'${implicit}' is already aliased in this @for expression.`;
    } else {
      out.set(implicit, alias);
      spans.set(implicit, { start: trimmedOffset, end: trimmedOffset + alias.length });
    }
  }
}

/**
 * Rejects two variables of a `@for` sharing a name, which the body could not tell apart: the item, the aliases and the
 * implicit variables keeping their own name, which the `@for` declares whether the body reads them or not.
 *
 * @param itemAlias - The item alias, if any.
 * @param itemAliasSpan - The span of the item alias, if any.
 * @param implicitAliases - The aliases of the implicit variables, in the order they are written.
 * @param implicitAliasSpans - The spans of the aliases.
 * @throws When two variables share a name, on the alias, or on the name written for an implicit variable.
 */
function assertUniqueForVariables(itemAlias: string | undefined, itemAliasSpan: Span | undefined, implicitAliases: ReadonlyMap<ForImplicitVariables, string>, implicitAliasSpans: ReadonlyMap<ForImplicitVariables, Span>): void {
  const declared = new Map<string, { role: string, span: Span }>();
  if (itemAlias) {
    declared.set(itemAlias, { role: 'the item of the @for', span: itemAliasSpan! });
  }

  for (const [implicit, alias] of implicitAliases) {
    const role = `the alias of ${implicit}`;
    const span = implicitAliasSpans.get(implicit)!;
    const first = declared.get(alias);
    if (first) {
      throw new Error(describeDuplicate(alias, first.role, role), { cause: span });
    }

    declared.set(alias, { role, span });
  }

  for (let i = 0; i < FOR_IMPLICIT_VARIABLES.length; i++) {
    const implicit = FOR_IMPLICIT_VARIABLES[i];
    const first = implicitAliases.has(implicit) ? undefined : declared.get(implicit);
    if (first) {
      throw new Error(describeDuplicate(implicit, first.role, `the implicit variable ${implicit} of the @for`), { cause: first.span });
    }
  }
}

/**
 * Trims a section of an `@for` expression, moving its offset past the leading whitespace.
 *
 * @param section - The section to trim.
 * @returns The trimmed section.
 */
function trimSection({ text, offset }: ForSection): ForSection {
  const trimmedStart = text.trimStart();
  return { text: trimmedStart.trimEnd(), offset: offset + text.length - trimmedStart.length };
}
