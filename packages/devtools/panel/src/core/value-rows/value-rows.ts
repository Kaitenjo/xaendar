import type { SourceView } from '../../../../src/types/inspected-node.type';
import type { ValuePath } from '../../../../src/types/panel-message.type';
import type { ValueView } from '../../../../src/types/value-view.type';

/**
 * A value, or a member of one, on a line of its own.
 */
export type ValueRow = {
  /**
   * What tells it from the others.
   */
  readonly key: string;
  /**
   * How many values hold it.
   */
  readonly depth: number;
  /**
   * Its name.
   */
  readonly name: string;
  /**
   * Its place, for the agent.
   */
  readonly path: ValuePath;
  /**
   * The value.
   */
  readonly value: ValueView;
  /**
   * Whether its members follow.
   */
  readonly open: boolean;
};

/**
 * Lists a value and the members the agent sent, each one followed by its own.
 *
 * @param name - The name of the value.
 * @param value - The value.
 * @param path - Its place.
 * @param depth - How many values hold it.
 * @returns The rows.
 */
export function toValueRows(name: string, value: ValueView, path: ValuePath, depth = 0): ValueRow[] {
  const rows: ValueRow[] = [{ key: JSON.stringify(path), depth, name, path, value, open: !!value.entries }];
  for (const entry of value.entries ?? []) {
    rows.push(...toValueRows(entry.name, entry.value, [...path, entry.name], depth + 1));
  }

  if (value.more) {
    rows.push({ key: `${JSON.stringify(path)}+`, depth: depth + 1, name: '…', path, value: { type: 'undefined', text: `${value.more} more`, expandable: false }, open: false });
  }

  return rows;
}

/**
 * A signal something reads, on a line of its own.
 */
export type SourceRow = {
  /**
   * How many computed signals read it before the effect does.
   */
  readonly depth: number;
  /**
   * The signal.
   */
  readonly source: SourceView;
};

/**
 * Lists the signals something reads, each computed one followed by the ones it reads.
 *
 * @param sources - The signals.
 * @param depth - How many computed signals read them.
 * @returns The rows.
 */
export function toSourceRows(sources: readonly SourceView[], depth = 0): SourceRow[] {
  return sources.flatMap(source => [{ depth, source }, ...toSourceRows(source.sources, depth + 1)]);
}

/**
 * Reads what the user wrote in place of a value: JSON, or `undefined`.
 *
 * @param text - The text.
 * @returns The JSON to send, left out for `undefined`; `undefined` when the text is neither.
 */
export function readEdit(text: string): { readonly json?: string } | undefined {
  if (text.trim() === 'undefined') {
    return {};
  }

  try {
    return { json: JSON.stringify(JSON.parse(text)) };
  } catch {
    return undefined;
  }
}
