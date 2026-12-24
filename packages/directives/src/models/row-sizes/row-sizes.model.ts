/**
 * The places of the rows of a list, one below the other: every row has the size given, but the ones whose difference from
 * it is added.
 *
 * N.B. Deliberate, to save time: the differences are kept in a Fenwick tree, so that the place of a row and the row at a
 * place take as many steps as the digits of their number in base 2, whatever the length of the list. Without differences
 * there is no tree, and both are one operation. Do not sum the rows one by one.
 */
export class RowSizes {
  /**
   * The size of a row without a difference.
   */
  private readonly _size: number;
  /**
   * How many rows there are.
   */
  private _count = 0;
  /**
   * The sums of the differences, by the ranges of a Fenwick tree starting at 1: `undefined` until one is added.
   */
  private _sums?: Float64Array | undefined;

  /**
   * Creates the places of no rows.
   *
   * @param size - The size of a row without a difference.
   */
  public constructor(size: number) {
    this._size = size;
  }

  /**
   * Starts again with rows without differences.
   *
   * @param count - How many rows there are.
   */
  public reset(count: number): void {
    this._count = count;
    this._sums = undefined;
  }

  /**
   * Makes a row taller or shorter.
   *
   * @param index - The index of the row.
   * @param difference - What is added to its size.
   */
  public add(index: number, difference: number): void {
    const sums = this._sums ??= new Float64Array(this._count + 1);
    for (let i = index + 1; i <= this._count; i += i & -i) {
      sums[i] += difference;
    }
  }

  /**
   * Gives the place of a row.
   *
   * @param index - The index of the row, or how many rows there are for the end of the last one.
   * @returns The distance of its top from the one of the first row.
   */
  public offsetOf(index: number): number {
    let offset = index * this._size;
    if (this._sums) {
      for (let i = index; i > 0; i -= i & -i) {
        offset += this._sums[i];
      }
    }

    return offset;
  }

  /**
   * Finds the row at a place.
   *
   * @param offset - The distance from the top of the first row.
   * @returns The index of the row, the first or the last one for a place out of the list.
   */
  public indexAt(offset: number): number {
    const last = Math.max(0, this._count - 1);
    if (offset <= 0) {
      return 0;
    }

    if (!this._sums) {
      return Math.min(last, Math.floor(offset / this._size));
    }

    let index = 0;
    let rest = offset;
    for (let step = 2 ** Math.floor(Math.log2(this._count)); step >= 1; step /= 2) {
      const next = index + step;
      if (next <= this._count) {
        const length = step * this._size + this._sums[next];
        if (length <= rest) {
          index = next;
          rest -= length;
        }
      }
    }

    return Math.min(last, index);
  }
}
