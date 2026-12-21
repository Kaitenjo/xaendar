import type { Span } from '../../types/span.type';
import type { ASTNode } from '../../parser/types/ast.type';

/**
 * What the compiler gives an extension to check the content of an element once it is parsed (see
 * `ExtensionElement.content`).
 */
export type ExtensionElementContent = {
  /**
   * The tag name of the element.
   */
  readonly tagName: string;
  /**
   * The span of its tag name.
   */
  readonly nameSpan: Span;
  /**
   * The nodes of its content, empty for a self-closing tag. The elements among them carry the data the extension took
   * from them (see `getElementData`): their own content is checked already.
   */
  readonly children: readonly ASTNode[];
  /**
   * What the extension took from the element (see `ExtensionElementAttributesFunction`).
   */
  readonly data: unknown;
};
