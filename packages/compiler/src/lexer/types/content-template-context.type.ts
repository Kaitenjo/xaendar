import type { Span } from '../../types/span.type';

/**
 * Where the name of a template is being written on a `<template>` child of an element (`<my-list><template ro`): the
 * name of a template the element is given as content.
 */
export type ContentTemplateContext = {
  /**
   * The tag name of the element holding the `<template>`.
   */
  readonly tagName: string;
  /**
   * The static `is` attribute of the element, the selector of the customized built-in element it is, `undefined` when
   * it has none.
   */
  readonly is: string | undefined;
  /**
   * The span of the part of the name written so far, empty when nothing is written yet.
   */
  readonly span: Span;
};
