/**
 * Counts the elements open in a part of a template by the names an end tag may close them with, so that an end tag
 * closing nothing is told at once: looked for among all the open elements, many of them would take a time growing with
 * the square of their number, at each completion asked in the editor.
 */
export class OpenTagNames {
  /**
   * The number of open elements each name closes.
   */
  private readonly _counts = new Map<string, number>();

  /**
   * Counts an element opened.
   *
   * @param tagName - Its tag name.
   */
  public open(tagName: string): void {
    this._count(tagName, 1);
  }

  /**
   * Leaves out an element that is no longer open.
   *
   * @param tagName - Its tag name.
   */
  public close(tagName: string): void {
    this._count(tagName, -1);
  }

  /**
   * Tells whether an end tag closes one of the open elements.
   *
   * @param name - The name of the end tag.
   * @returns `true` when it does.
   */
  public has(name: string): boolean {
    return !!this._counts.get(name);
  }

  /**
   * Adds to the counts of the names closing an element.
   *
   * @param tagName - The tag name of the element.
   * @param added - What to add.
   */
  private _count(tagName: string, added: number): void {
    const names = new Set([tagName, removeScope(tagName)]);
    for (const name of names) {
      this._counts.set(name, (this._counts.get(name) ?? 0) + added);
    }
  }
}

/**
 * Tells whether an end tag closes an element, whose scope it may leave out (`</acme-button>` closes
 * `<legacy:acme-button>`).
 *
 * @param name - The name of the end tag.
 * @param tagName - The tag name of the element.
 * @returns `true` when it does.
 */
export function closesTag(name: string, tagName: string): boolean {
  return name === tagName || name === removeScope(tagName);
}

/**
 * Removes the scope of a tag name.
 *
 * @param tagName - The tag name, e.g. `legacy:acme-button`.
 * @returns The name without it, e.g. `acme-button`.
 */
function removeScope(tagName: string): string {
  return tagName.slice(tagName.indexOf(':') + 1);
}
