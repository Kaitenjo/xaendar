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
   * The name the class is exported as by its module.
   */
  readonly className: string;
  /**
   * The name of its module in the build, relative to the folder of the package and without extension.
   */
  readonly module: string;
};
