import type { MemberDeclaration } from './member-declaration.type';

/**
 * A template a component reads from its content, declared by an accessor decorated with
 * `@Query.contentTemplate`, `@Query.contentTemplateRequired` or `@Query.contentTemplateAll`: the
 * `<template name(…)>` its element is given among its children.
 */
export type ComponentContentTemplateMetadata = {
  /**
   * The labeled tuple of the arguments the component renders the template with, referenced through the accessor
   * (`TemplateRef<[user: User]>` gives `[user: User]`), `unknown[]` when the accessor declares no type.
   */
  type: string;
  /**
   * How many templates the component reads under the name: `optional` at most one, `required` exactly one, `all` any
   * number.
   */
  kind: 'optional' | 'required' | 'all';
  /**
   * Where the accessor is declared: in the class itself, or in one of its base classes. Absent for a component of a
   * compiled library.
   */
  declaration?: MemberDeclaration;
};
