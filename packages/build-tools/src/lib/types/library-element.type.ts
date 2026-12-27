/**
 * An element a library defines, as its generated declarations name it.
 */
export type LibraryElement = {
  /**
   * The tag of the element.
   */
  readonly selector: string;
  /**
   * The name the class is imported as in the declarations: its own, or followed by a number when another class of the
   * library has the same name.
   */
  readonly local: string;
  /**
   * The name of the class in its module.
   */
  readonly className: string;
  /**
   * The name its module exports the class as: its own, `default`, or another one.
   */
  readonly exportName: string;
  /**
   * The name of its module in the build, relative to the folder of the package and without extension.
   */
  readonly module: string;
  /**
   * The type of the element: its local name, followed by `any` for each of the type parameters of a generic class up to
   * the first one with a default (`TableComponent<any>`).
   */
  readonly type: string;
};
