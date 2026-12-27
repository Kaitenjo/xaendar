/**
 * A part of a file, from its first byte to its last one included.
 */
export type ByteRange = { readonly start: number, readonly end: number };

/**
 * Reads the part of a file a `Range` header asks for: `bytes=0-499`, `bytes=500-` (to its end) or `bytes=-500` (its last ones).
 *
 * @param header - The header.
 * @param size - The bytes of the file.
 * @returns The part, `null` for one the file does not reach (a `416`), `undefined` when the whole file is to be sent: without header,
 * with one that cannot be read, or asking for several parts.
 */
export function parseByteRange(header: string | undefined, size: number): ByteRange | null | undefined {
  const [, first, last] = /^bytes=(\d*)-(\d*)$/.exec(header ?? '') ?? [];
  if (first) {
    const start = Number(first);
    const end = last ? Number(last) : size - 1;
    if (last && end < start) {
      return undefined;
    }

    return start < size ? { start, end: Math.min(end, size - 1) } : null;
  }

  if (!last) {
    return undefined;
  }

  const start = Math.max(0, size - Number(last));
  return start < size ? { start, end: size - 1 } : null;
}
