/**
 * Gives random values that a seed repeats, so that a failure can be run again.
 */
export class Random {
  /**
   * The state of the generator (mulberry32).
   */
  #state;

  /**
   * @param seed - The seed.
   */
  constructor(seed) {
    this.#state = seed;
  }

  /**
   * Gives a whole number.
   *
   * @param limit - The limit, never reached.
   * @returns The number, from 0.
   */
  next(limit) {
    this.#state = this.#state + 0x6D2B79F5 | 0;
    let mixed = Math.imul(this.#state ^ this.#state >>> 15, 1 | this.#state);
    mixed = mixed + Math.imul(mixed ^ mixed >>> 7, 61 | mixed) ^ mixed;
    return ((mixed ^ mixed >>> 14) >>> 0) % limit;
  }

  /**
   * Picks an item.
   *
   * @param items - The items.
   * @returns One of them.
   */
  pick(items) {
    return items[this.next(items.length)];
  }

  /**
   * Joins random pieces into a text.
   *
   * @param pieces - The pieces.
   * @param most - The most pieces to join, one at least.
   * @returns The text.
   */
  text(pieces, most) {
    return Array.from({ length: 1 + this.next(most) }, () => this.pick(pieces)).join('');
  }
}
