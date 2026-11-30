/**
 * A component or a directive a scope declares (see `ScopeDeclaration`): the name it has in the scope, and the import
 * of its class in the module of the scope, or the class the module declares.
 */
export type ScopeEntry = {
  /**
   * The tag name of the component, or the selector of the directive, in the scope.
   */
  readonly key: string;
  /**
   * The name the module of the class exports it with (`default` for a default export).
   */
  readonly imported: string;
  /**
   * The name of the class in the module of the scope.
   */
  readonly local: string;
  /**
   * The path the module of the scope imports the class from, as written, or the path of the module itself for a class
   * it declares.
   */
  readonly path: string;
  /**
   * The folder of the module of the scope, which a relative {@link path} is resolved against.
   */
  readonly baseDir: string;
};
