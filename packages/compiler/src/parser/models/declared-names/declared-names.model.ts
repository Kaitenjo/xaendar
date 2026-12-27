/**
 * The names an element, or a directive, binds so far, while the branches of its conditional bindings are checked one
 * after the other: the names of a branch are taken back once it is checked.
 *
 * N.B. Deliberate, for speed: one set for the whole element, never a copy for each branch, which would make the check
 * quadratic for an element with many conditional bindings (16 seconds for 20,000 of them).
 */
export class DeclaredNames {
  /**
   * The names declared.
   */
  private readonly _names = new Set<string>();

  /**
   * The same names, in the order they were declared.
   */
  private readonly _order = new Array<string>();

  /**
   * How many names are declared: the point {@link takeBack} goes back to.
   */
  public get size(): number {
    return this._order.length;
  }

  /**
   * Tells whether a name is declared.
   *
   * @param name - The name.
   * @returns `true` if the name is declared.
   */
  public has(name: string): boolean {
    return this._names.has(name);
  }

  /**
   * Declares a name, once.
   *
   * @param name - The name.
   */
  public add(name: string): void {
    if (!this._names.has(name)) {
      this._names.add(name);
      this._order.push(name);
    }
  }

  /**
   * Takes back the names declared since there were `size` of them.
   *
   * @param size - The names to keep, the first ones declared.
   * @returns The names taken back, in the order they were declared.
   */
  public takeBack(size: number): string[] {
    const names = this._order.splice(size);
    for (let i = 0; i < names.length; i++) {
      this._names.delete(names[i]);
    }

    return names;
  }
}
