/**
 * What a Custom Elements Manifest tells of anything it names, read from its JSDoc.
 */
export type CustomElementsManifestDocumented = {
  /**
   * The name: empty for the default slot.
   */
  name: string;
  /**
   * The description, in Markdown.
   */
  description?: string;
  /**
   * Whether it is deprecated: the reason, when the JSDoc gives one.
   */
  deprecated?: string | true;
};
