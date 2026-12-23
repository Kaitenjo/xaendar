/**
 * An element of an XML document, as `parseXml` reads it.
 */
export type XmlElement = {
  /**
   * The name of the element as it is written, its prefix included (`xliff`, `xlf:unit`).
   */
  readonly name: string;
  /**
   * The attributes, by the name as written (`xml:space`, `xmlns`), their values decoded.
   */
  readonly attributes: Readonly<Record<string, string>>;
  /**
   * What the element holds, in order: the text (decoded, a CDATA section included) and the elements.
   */
  readonly children: readonly (XmlElement | string)[];
};
