/**
 * The options of `@Injectable`.
 */
export type InjectableOptions = {
  /**
   * Whether the root creates an instance of the class when no provider gives it: once per document, the first time it
   * is injected.
   */
  readonly root: boolean;
};
