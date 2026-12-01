/**
 * The document of a page rendered on the server: the parent of the element of its root, the last node the code reading
 * the tree of the server DOM reaches, as the document of a browser (see `ServerElement.parentNode`). Each page has its
 * own, so that what such code keeps by document is never shared by the pages rendered at the same time.
 */
export class ServerDocument {
  /**
   * The type of the node, the one of a document.
   */
  public readonly nodeType = 9;
  /**
   * The parent of the node: a document has none.
   */
  public readonly parentNode = null;
}
