import type { DeferNode } from '../../../parser/types/nodes/defer-node.type';
import type { TemplateNode } from '../../../parser/types/nodes/template-node.type';

/**
 * A part of the template whose nodes are rendered together: the template itself, the content of a template
 * (`<template name(…)>`), rendered by each `@render` calling it, or the deferred parts of a `@defer` (its content, its
 * `@loading` and its `@error`), rendered once the template holding it is: a read of their free reads is never too
 * early, no `@render` rendering them.
 */
export type Level = TemplateNode | DeferNode | null;
