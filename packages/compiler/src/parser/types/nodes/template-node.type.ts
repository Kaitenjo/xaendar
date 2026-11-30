import type { Span } from '../../../types/span.type';
import type { ASTNodeWithSpan } from '../ast-node-with-span.type';
import type { ASTNode } from '../ast.type';
import type { AttributeNode } from './attribute-node.type';
import type { ASTNodeType } from '../node.enum';
import type { TemplateDeclarationNode } from './template-declaration-node.type';
import type { TemplateParameterNode } from './template-parameter-node.type';

/**
 * AST node representing the declaration of a template, e.g. `<template row(item: Item)>…</template>`: its content is
 * rendered by each `@render` calling it, e.g. `@render row(item)`, and nowhere it is declared.
 */
export type TemplateNode = ASTNodeWithSpan<{
  /**
   * Discriminant identifying this node as a template.
   */
  type: ASTNodeType.Template;
  /**
   * Span of the tag name in the opening tag, `template` in `<template`.
   */
  nameSpan: Span;
  /**
   * Span of the tag name in the closing tag, `undefined` for a self-closing tag.
   */
  closeNameSpan?: Span;
  /**
   * The name of the template, e.g. `row` in `<template row(item: Item)>`.
   */
  declaration: TemplateDeclarationNode;
  /**
   * The parameters of the template, in the order they are declared.
   */
  parameters: TemplateParameterNode[];
  /**
   * The static attributes written on the `<template>` (`header="Total"`), which a component given the template as
   * content reads with `@Query.contentTemplateAll`: absent when it has none.
   */
  attributes?: AttributeNode[];
  /**
   * Child AST nodes rendered by each instance of the template.
   */
  children: ASTNode[];
}>
