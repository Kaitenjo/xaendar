import { NoArgsFunction } from '@xaendar/types';
import type { Span } from '../../../types/span.type';
import { TokenType } from '../../../lexer/types/token-type.enum';
import { ImportPathToken } from '../../../lexer/types/tokens/import-path-token.type';
import { ImportToken } from '../../../lexer/types/tokens/import-token.type';
import { IDENTIFIER } from '../../../lexer/utils/chars/chars.utils';
import { ParserCursor } from '../../models/parser-cursor/parser-cursor.model';
import { ASTNode } from '../../types/ast.type';
import type { MaybeASTNodeWithSpan } from '../../types/maybe-ast-node-with-span.type';
import { ASTNodeType } from '../../types/node.enum';
import { ImportNode } from '../../types/nodes/import-node.type';
import { ImportSpecifier } from '../../types/nodes/import-specifier.type';
import { isValidIdentifier } from '../../utils/identifier/identifier.utils';

/**
 * A namespace import, `* as ns`, as the lexer gives it: its words separated by spaces.
 */
const NAMESPACE_SPECIFIER = new RegExp(`^\\* +as +(${IDENTIFIER})$`, 'u');

/**
 * A default import with its alias, `default as D`.
 */
const DEFAULT_SPECIFIER = new RegExp(`^default +as +(${IDENTIFIER})$`, 'u');

/**
 * A named import with its optional alias, `foo` or `foo as bar`.
 */
const NAMED_SPECIFIER = new RegExp(`^(${IDENTIFIER})(?: +as +(${IDENTIFIER}))?$`, 'u');

/**
 * Parses an `@import` statement.
 *
 * Extracts specifiers with optional aliases and maps them to structured
 * `ImportSpecifier` objects, each local name once in the template. Supports:
 * - `foo` → imported: 'foo', local: 'foo'
 * - `foo as bar` → imported: 'foo', local: 'bar'
 * - `default as D` → imported: 'default', local: 'D'
 * - `* as ns` → imported: '*', local: 'ns'
 *
 * @throws If a specifier is not valid, or its local name is already imported.
 */
export function parseImport(cursor: ParserCursor, _parseNode: NoArgsFunction<ASTNode | undefined>, _token: ImportPathToken): MaybeASTNodeWithSpan<ImportNode> {
  const specifiers = new Array<ImportSpecifier>();
  let lazy = false;

  while (cursor.peek().type === TokenType.IMPORT) {
    cursor.advance();
    const { parts: [rawSpecifier], specifierSpan, lazy: lazySpecifier } = cursor.getCurrentToken<ImportToken>().value;
    lazy = lazySpecifier === true;
    const specifier = parseSpecifier(rawSpecifier, specifierSpan);
    if (cursor.importedNames.has(specifier.local)) {
      throw new Error(`'${specifier.local}' is already imported: import it once, or give this import another name with as, e.g. { ${specifier.imported} as other }`, { cause: specifier.localSpan });
    }

    cursor.importedNames.add(specifier.local);
    specifiers.push(specifier);
  }

  // Consume TokenType.IMPORT_PATH
  cursor.advance();
  // Where the path is written is the lexer's to tell: looked for in the template, a path written with an escape is not found
  const { parts: [path], pathSpan } = cursor.getCurrentToken<ImportPathToken>().value;

  const node: MaybeASTNodeWithSpan<ImportNode> = {
    type: ASTNodeType.Import,
    specifiers,
    path,
    pathSpan
  };
  if (lazy) {
    node.lazy = true;
  }

  return node;
}

/**
 * Parses a single import specifier string.
 *
 * @param raw - The raw specifier string (may include 'as' alias).
 * @param span - Where the specifier is written in the template, from its first character to its last one (see
 *   `ImportToken.specifierSpan`).
 * @returns An `ImportSpecifier` with `imported` and `local` fields and their spans.
 * @throws If the specifier format is invalid, or its local name is a reserved word (`class`, `default`…), which no
 *   expression could read nor the generated module import.
 */
export function parseSpecifier(raw: string, span: Span): ImportSpecifier {
  const specifier = matchSpecifier(raw, span);
  const { local, localSpan } = specifier;
  if (!isValidIdentifier(local)) {
    throw new Error(`'${local}' is not a valid name for an import: it must be an identifier, e.g. { default as Card }`, { cause: localSpan });
  }

  return specifier;
}

/**
 * Reads the names of an import specifier.
 *
 * @param raw - The raw specifier string (may include 'as' alias).
 * @param span - Where the specifier is written in the template.
 * @returns The specifier.
 * @throws If the specifier format is invalid.
 */
function matchSpecifier(raw: string, span: Span): ImportSpecifier {
  // The lexer gives a specifier without the whitespace of the template around it, and with spaces between its
  // words: any other character the JavaScript reads as whitespace (a form feed, a no-break space) is part of the
  // names, which it makes invalid. Trimmed away, it stayed in the span the names are located with.
  // Namespace import: `* as ns`
  const namespaceMatch = raw.match(NAMESPACE_SPECIFIER);
  if (namespaceMatch) {
    return toSpecifier('*', namespaceMatch[1], span);
  }

  // Default import with alias: `default as D`
  const defaultMatch = raw.match(DEFAULT_SPECIFIER);
  if (defaultMatch) {
    return toSpecifier('default', defaultMatch[1], span);
  }

  // Named import with optional alias: `foo` or `foo as bar`
  const namedMatch = raw.match(NAMED_SPECIFIER);
  if (namedMatch) {
    return toSpecifier(namedMatch[1], namedMatch[2] ?? namedMatch[1], span);
  }

  throw `Invalid import specifier "${raw}".`;
}

/**
 * Describes an import specifier with the spans of its names: the exported name always starts the specifier, the local
 * alias always ends it, whatever whitespace is written between them.
 *
 * @param imported - The exported name.
 * @param local - The local name.
 * @param span - Where the specifier is written in the template.
 * @returns The specifier.
 */
function toSpecifier(imported: string, local: string, { start, end }: Span): ImportSpecifier {
  return {
    imported,
    local,
    importedSpan: { start, end: start + imported.length },
    localSpan: { start: end - local.length, end }
  };
}
