/**
 * What the compiler reads of an interface of the DOM library, from all its declarations: the library merges several of
 * some interfaces.
 */
export type DomInterface = {
  /**
   * The names of the members it declares itself.
   */
  readonly members: string[];
  /**
   * The names of the interfaces it extends.
   */
  readonly bases: string[];
};

/**
 * What the compiler reads of the DOM library of the TypeScript of the project (`lib.dom.d.ts`).
 */
export type DomLibrary = {
  /**
   * The names each interface declares, by name of the interface.
   */
  readonly interfaces: ReadonlyMap<string, DomInterface>;
  /**
   * The name of the class of each native HTML element, by tag (`button` → `HTMLButtonElement`), as
   * `HTMLElementTagNameMap` declares them.
   */
  readonly tagClasses: ReadonlyMap<string, string>;
};
