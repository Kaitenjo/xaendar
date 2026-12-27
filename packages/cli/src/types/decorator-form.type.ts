import type { NodePath } from '@babel/core';

/**
 * The part of a decorator of `@xaendar/core` a use of it needs, exported by itself (see `linkDecoratorForms`).
 */
export type DecoratorForm = {
  /**
   * The name of the export.
   */
  readonly name: string;
  /**
   * What the export is written in place of: the reference to the decorator, or the member of it read (`Query.ref`).
   */
  readonly path: NodePath;
};
