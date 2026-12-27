import { Span } from '../../../types/span.type.js';
import type { LineMapping } from '../../types/line-mapping.type.js';
import type { LinePart } from '../../types/line-part.type';
import type { Line } from '../../types/line.type.js';
import type { MappedPart } from '../../types/mapped-part.type';

/**
 * Marks a text fragment as originating from a span in the template source.
 */
export function mapped(text: string, span: Span): MappedPart {
  return { text, span };
}

/**
 * Marks a text fragment as originating from a span in the template source, together with the finer mappings
 * of its parts (e.g. the identifiers of an expression, see `resolveExpression`), whose columns are relative to
 * the start of the fragment. The whole fragment stays mapped onto `span`, as a fallback for the columns no
 * finer mapping covers.
 *
 * @param text - The text of the fragment.
 * @param span - The span of the template the whole fragment comes from.
 * @param segments - The finer mappings of the parts of the fragment.
 * @returns The mapped fragment.
 */
export function mappedSegments(text: string, span: Span, segments: readonly LineMapping[]): MappedPart {
  return { text, span, segments };
}

/**
 * Writes a mapped fragment between parentheses, mapped with it: TypeScript reports some errors on the value it checks from
 * the parenthesis opening it, as the one of a signal left uncalled.
 *
 * @param fragment - The fragment, mapped with the parts of its text.
 * @returns The fragment between parentheses.
 */
export function parenthesized({ text, span, segments }: MappedPart): MappedPart {
  return {
    text: `(${text})`,
    span,
    segments: segments?.map(({ columnStart, columnEnd, original }) => ({ columnStart: columnStart + 1, columnEnd: columnEnd + 1, original }))
  };
}

/**
 * Composes a single line from static string parts and mapped parts.
 * Each mapping's column is computed from the length of text already
 * accumulated — no `indexOf`, no risk of matching the wrong occurrence
 * of a repeated substring.
 */
export function line(...parts: LinePart[]): Line {
  let text = '';
  const mappings = new Array<LineMapping>();

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (typeof part === 'string') {
      text = `${text}${part}`;
    } else {
      const columnStart = text.length;
      text = `${text}${part.text}`;
      mappings.push({ columnStart, columnEnd: text.length, original: part.span });

      const { segments } = part;
      if (segments?.length) {
        for (let j = 0; j < segments.length; j++) {
          const { columnStart: segmentStart, columnEnd: segmentEnd, original } = segments[j];
          mappings.push({ columnStart: columnStart + segmentStart, columnEnd: columnStart + segmentEnd, original });
        }
      }
    }
  }

  return mappings.length ? { text, mappings } : { text };
}

/**
 * Purely structural line with no source mappings (boilerplate).
 */
export function plain(text: string): Line {
  return { text };
}

export function indentLines(lines: Line[]): Line[] {
  return lines.map(line => ({
    text: ' '.repeat(2) + line.text,
    mappings: line.mappings?.map(mapping => ({
      ...mapping,
      columnStart: mapping.columnStart + 2,
      columnEnd: mapping.columnEnd + 2,
    })),
  }));
}
