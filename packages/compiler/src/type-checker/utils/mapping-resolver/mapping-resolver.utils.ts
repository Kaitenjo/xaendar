import { fromSignalConstant } from '../../../generator/utils/signal-path/signal-path.utils';
import { Span } from '../../../types/span.type.js';
import type { LineMapping } from '../../types/line-mapping.type.js';
import type { TemplatePosition } from '../../types/template-position.type.js';
import { TypeCheckResult } from '../../types/type-checker-result.type.js';

/**
 * The `root.` the shim reads the members of the component through, as TypeScript quotes it in a message
 * (`'root.maybe' is possibly 'null'`): not after a name or a `.` (`item.root.x`, where `root` is a property). Or a string
 * literal type, written between double quotes with its escapes (`"see root.config"`, the static value of an input), which
 * {@link toTemplateMessage} copies as it is: matched first, the `root.` it holds is never matched alone. Or the constant
 * holding the value of a narrowed signal (`__if12_user`, `__switch12_users·user`, see `narrowSignals`; `__read_user` in one expression, see `findRepeatedReads`;
 * `__await12_user` in an `@await`), capturing its path.
 */
const SHIM_NAME = /"(?:[^"\\]|\\.)*"?|(?<![.\\$\u200c-\u200d\p{ID_Continue}])(?:root\.(?=[\p{ID_Start}$_\\])|__(?:if\d+|switch\d+|await\d+|read)_([$\u200c-\u200d\p{ID_Continue}]+))/gsu;

/**
 * Finds the narrowest mapping containing a {line, character} position in the generated shim (0-based, same
 * convention as `ts.getLineAndCharacterOfPosition`): an identifier of an expression rather than the whole
 * expression, when both contain the position.
 *
 * Given the length of what starts at the position (a diagnostic), the narrowest mapping containing all of it is
 * preferred, if any: a diagnostic on `root.user()` falls on the mapping of the call, `user()`, rather than on the one of
 * `root.user`, which contains only its start. A mapping going on in the next line contains what goes on with it. Of two mappings covering as many columns, the one covering fewer
 * characters of the template is the narrower (see {@link isNarrower}).
 *
 * @param table - The mapping table of the shim.
 * @param position - The position in the shim body.
 * @param length - The number of columns starting at the position, e.g. the length of a diagnostic.
 * @returns The narrowest mapping containing the position, or `undefined` if none does.
 */
export function findTemplateMapping(table: TypeCheckResult['mappingTable'], position: TemplatePosition, length = 0): LineMapping | undefined {
  const mappings = table.get(position.line);
  if (!mappings?.length) {
    return undefined;
  }

  let narrowest: LineMapping | undefined;
  let covering: LineMapping | undefined;
  const { character } = position;

  for (let i = 0; i < mappings.length; i++) {
    const mapping = mappings[i];
    if (character < mapping.columnStart || character >= mapping.columnEnd) {
      continue;
    }

    if (!narrowest || isNarrower(mapping, narrowest)) {
      narrowest = mapping;
    }

    if ((character + length <= mapping.columnEnd || mapping.continues) && (!covering || isNarrower(mapping, covering))) {
      covering = mapping;
    }
  }

  return covering ?? narrowest;
}

/**
 * Tells whether a mapping is narrower than another one: it covers fewer columns of the shim, or as many and fewer
 * characters of the template, as the read of a member (`root.title`) mapped onto its name rather than onto the whole
 * binding it is the only part of.
 *
 * @param mapping - The candidate mapping.
 * @param current - The narrowest mapping found so far.
 * @returns `true` if `mapping` is narrower.
 */
function isNarrower(mapping: LineMapping, current: LineMapping): boolean {
  const columns = width(mapping) - width(current);
  return columns < 0 || (columns === 0 && mapping.original.end - mapping.original.start < current.original.end - current.original.start);
}

/**
 * Writes the message of a diagnostic TypeScript reports on the shim of a template with the names the template writes:
 * a member of the component without the `root.` the shim reads it through, the value of a narrowed signal as its call
 * (`user()` for `__if12_user`). A string literal type (`"see root.config"`,
 * the static value of an input) is copied as it is.
 *
 * @example
 * toTemplateMessage("'root.maybe' is possibly 'null'."); // "'maybe' is possibly 'null'."
 *
 * @param message - The message.
 * @returns The message, naming the members as the template does.
 */
export function toTemplateMessage(message: string): string {
  return message.replace(SHIM_NAME, (match, signal?: string) => match[0] === '"' ? match : signal ? `${fromSignalConstant(signal)}()` : '');
}

/**
 * Converts a position of the shim, and the columns after it, through the mapping containing it: the exact characters
 * when the mapping copies the template one to one (a member of an object literal), the whole span of the mapping
 * otherwise.
 *
 * @param mapping - The mapping.
 * @param character - The column of the shim the position is at.
 * @param length - The number of columns starting at the position, e.g. the length of a diagnostic.
 * @returns The span of the template.
 */
export function toMappedSpan(mapping: LineMapping, character: number, length: number): Span {
  const { original, columnStart } = mapping;
  if (width(mapping) !== original.end - original.start) {
    return original;
  }

  const start = original.start + character - columnStart;
  return { start, end: Math.min(start + length, original.end) };
}

/**
 * Given a {line, character} position in the generated shim (0-based, same
 * convention as `ts.getLineAndCharacterOfPosition`), resolves the
 * corresponding span in the original template: the one of the narrowest mapping containing the position, and the
 * columns after it if one can (see {@link findTemplateMapping}), only the part of it those columns copy when their length
 * is given (see {@link toMappedSpan}), or the one of the closest mapping of the line when none contains it.
 *
 * Returns `undefined` if the line has no mapping at all (e.g. a purely
 * structural/boilerplate line: `function typeCheck() {`, `}`, the
 * unmapped part of `for (...) {`, etc.) — in that case it's best to fall
 * back to the nearest enclosing node, if tracked elsewhere, or to show the
 * "raw" error on the shim line itself.
 */
export function resolveTemplateSpan(table: TypeCheckResult['mappingTable'], position: TemplatePosition, length = 0): Span | undefined {
  const mappings = table.get(position.line);
  if (mappings) {
    const narrowest = findTemplateMapping(table, position, length);
    if (narrowest) return length ? toMappedSpan(narrowest, position.character, length) : narrowest.original;

    return mappings.reduce((closest, mapping) => {
      const dist = Math.min(Math.abs(position.character - mapping.columnStart), Math.abs(position.character - mapping.columnEnd));
      const closestDist = Math.min(Math.abs(position.character - closest.columnStart), Math.abs(position.character - closest.columnEnd));
      return dist < closestDist ? mapping : closest;
    }).original;
  }
}

/**
 * Converts an offset of the template into the {line, character} position of the shim body generated from it,
 * the inverse of {@link resolveTemplateSpan}.
 *
 * Only the mappings copying the template one to one, i.e. covering as many columns of the shim as characters
 * of the template (an identifier, a piece of an expression copied verbatim), can convert a single offset:
 * the narrowest one containing the offset is chosen. An offset at the end of a mapping is contained in it too,
 * so that a position right after an identifier (where the completion of a name is asked) is converted as well.
 *
 * @param table - The mapping table of the shim.
 * @param templateOffset - The offset in the template.
 * @returns The position in the shim body, or `undefined` if the offset is not in a mapped expression, such as static HTML text.
 */
export function resolveShimPosition(table: TypeCheckResult['mappingTable'], templateOffset: number): TemplatePosition | undefined {
  let found: { line: number, mapping: LineMapping } | undefined;

  for (const [line, mappings] of table) {
    for (let i = 0; i < mappings.length; i++) {
      const mapping = mappings[i];
      const { start, end } = mapping.original;
      const isOneToOne = width(mapping) === end - start;
      if (isOneToOne && templateOffset >= start && templateOffset <= end && (!found || isBetterShimMapping(mapping, found.mapping, templateOffset))) {
        found = { line, mapping };
      }
    }
  }

  return found && { line: found.line, character: found.mapping.columnStart + templateOffset - found.mapping.original.start };
}

/**
 * Tells whether a mapping containing an offset of the template is a better candidate than another one to convert it:
 * a mapping containing the offset strictly, i.e. not just ending at it, wins, then the narrowest one.
 *
 * @param mapping - The candidate mapping.
 * @param current - The best mapping found so far.
 * @param templateOffset - The offset to convert.
 * @returns `true` if `mapping` is the better candidate.
 */
function isBetterShimMapping(mapping: LineMapping, current: LineMapping, templateOffset: number): boolean {
  const strictly = templateOffset < mapping.original.end;
  const currentStrictly = templateOffset < current.original.end;
  return strictly !== currentStrictly ? strictly : width(mapping) < width(current);
}

/**
 * Returns the number of columns of the shim a mapping covers.
 *
 * @param mapping - The mapping.
 * @returns Its width.
 */
function width(mapping: LineMapping): number {
  return mapping.columnEnd - mapping.columnStart;
}
