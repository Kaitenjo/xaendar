import { NoArgsFunction } from '@xaendar/types';
import { TokenType } from '../../../lexer/types/token-type.enum';
import { ImportPathToken } from '../../../lexer/types/tokens/import-path-token.type';
import { ImportToken } from '../../../lexer/types/tokens/import-token.type';
import { ParserCursor } from '../../models/parser-cursor/parser-cursor.model';
import { ASTNode } from '../../types/ast.type';
import type { MaybeASTNodeWithSpan } from '../../types/maybe-ast-node-with-span.type';
import { ASTNodeType } from '../../types/node.enum';
import { ImportNode } from '../../types/nodes/import-node.type';
import { ImportSpecifier } from '../../types/nodes/import-specifier.type';
import { isValidIdentifier } from '../../utils/identifier/identifier.utils';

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
    const { parts: [rawSpecifier], span, lazy: lazySpecifier } = cursor.getCurrentToken<ImportToken>().value;
    lazy = lazySpecifier === true;
    const specifier = parseSpecifier(rawSpecifier, cursor.findSpan(rawSpecifier.trim(), span.start).start);
    if (cursor.importedNames.has(specifier.local)) {
      throw new Error(`'${specifier.local}' is already imported: import it once, or give this import another name with as, e.g. { ${specifier.imported} as other }`, { cause: specifier.localSpan });
    }

    cursor.importedNames.add(specifier.local);
    specifiers.push(specifier);
  }

  // Consume TokenType.IMPORT_PATH
  cursor.advance();
  const { parts: [path], span } = cursor.getCurrentToken<ImportPathToken>().value;

  const node: MaybeASTNodeWithSpan<ImportNode> = {
    type: ASTNodeType.Import,
    specifiers,
    path,
    // The token starts with the `from` keyword, which the path may contain too
    pathSpan: cursor.findSpan(path, cursor.findSpan('from', span.start).end)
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
 * @param offset - The offset of the trimmed specifier in the template.
 * @returns An `ImportSpecifier` with `imported` and `local` fields and their spans.
 * @throws If the specifier format is invalid, or its local name is a reserved word (`class`, `default`…), which no
 *   expression could read nor the generated module import.
 */
export function parseSpecifier(raw: string, offset: number): ImportSpecifier {
  const specifier = matchSpecifier(raw, offset);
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
 * @param offset - The offset of the trimmed specifier in the template.
 * @returns The specifier.
 * @throws If the specifier format is invalid.
 */
function matchSpecifier(raw: string, offset: number): ImportSpecifier {
  const trimmed = raw.trim();
  // Namespace import: `* as ns`
  const namespaceMatch = trimmed.match(/^\*\s+as\s+([A-Za-z_$][\w$]*)$/);
  if (namespaceMatch) {
    return toSpecifier('*', namespaceMatch[1], offset, trimmed.length);
  }

  // Default import with alias: `default as D`
  const defaultMatch = trimmed.match(/^default\s+as\s+([A-Za-z_$][\w$]*)$/);
  if (defaultMatch) {
    return toSpecifier('default', defaultMatch[1], offset, trimmed.length);
  }

  // Named import with optional alias: `foo` or `foo as bar`
  const namedMatch = trimmed.match(/^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/);
  if (namedMatch) {
    return toSpecifier(namedMatch[1], namedMatch[2] ?? namedMatch[1], offset, trimmed.length);
  }

  throw `Invalid import specifier "${raw}".`;
}

/**
 * Describes an import specifier with the spans of its names: the exported name always starts the specifier, the local
 * alias always ends it.
 *
 * @param imported - The exported name.
 * @param local - The local name.
 * @param offset - The offset of the trimmed specifier in the template.
 * @param length - The length of the trimmed specifier.
 * @returns The specifier.
 */
function toSpecifier(imported: string, local: string, offset: number, length: number): ImportSpecifier {
  return {
    imported,
    local,
    importedSpan: { start: offset, end: offset + imported.length },
    localSpan: { start: offset + length - local.length, end: offset + length }
  };
}
