import type { ExtensionElement } from './extension-element.type';

/**
 * The functions an extension gives to the elements (see `ExtensionElement`), with the name of the extension.
 */
export type ExtensionElementEntry = Readonly<{
  /**
   * The name of the extension.
   */
  extension: string;
} & Pick<ExtensionElement, 'attributes' | 'content'>>;
