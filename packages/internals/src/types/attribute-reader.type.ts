/**
 * Reads the attributes of an element (see `describeUnsafeElementAttribute`): the element itself, or the attributes the
 * template writes for it.
 */
export interface AttributeReader {
  /**
   * Reads the value of an attribute.
   *
   * @param name - The name of the attribute.
   * @returns The value, `null` or `undefined` for an attribute the element does not have.
   */
  getAttribute(name: string): string | null | undefined;

  /**
   * Lists the names of the attributes of the element, as written: an attribute that {@link getAttribute} does not find
   * by its name is looked for among them whatever its case, as the parser of the browser writes the name of an
   * attribute of the HTML of the server in the case of the element (`attributename` as `attributeName`).
   *
   * @returns The names.
   */
  getAttributeNames?(): string[];
}
