import type { Span } from '../../../types/span.type';
import type { I18nMarker } from '../i18n-marker.type';
import type { ASTNodeWithSpan } from '../ast-node-with-span.type';
import { ASTNode } from '../ast.type';
import { ASTNodeType } from '../node.enum';
import { AttributeNode } from './attribute-node.type';
import type { ClassBindingNode } from './class-binding-node.type';
import { ConditionalBindingNode } from './conditional-binding-node.type';
import { DirectiveNode } from './directive-node.type';
import type { ElementRefNode } from './element-ref-node.type';
import { EventNode } from './event-node.type';
import type { PartBindingNode } from './part-binding-node.type';
import { StructuralDirectiveNode } from './structural-directive-node.type';
import type { StyleBindingNode } from './style-binding-node.type';

/**
 * AST node representing an HTML element with a tag name, attributes, events, and children.
 */
export type ElementNode = ASTNodeWithSpan<{
  /**
   * Discriminant identifying this node as an element.
   */
  type: ASTNodeType.Element
  /**
   * The HTML tag name of the element.
   */
  tagName: string;
  /**
   * Span of the tag name in the opening tag, e.g. `docs-search` in `<docs-search>`, without the scope it names.
   */
  nameSpan: Span;
  /**
   * The name of the scope the tag names, e.g. `legacy` in `<legacy:acme-button>`: the element is the component the
   * scope defines under {@link tagName} (see `createScope` of `@xaendar/core`). `undefined` for any other element.
   */
  scope?: string;
  /**
   * Span of the name of the scope in the opening tag, when the tag names one.
   */
  scopeSpan?: Span;
  /**
   * The selector of the customized built-in element the element is, e.g. `copy-button` in
   * `<button is="copy-button">`: its component, the tag extending, is looked up by it instead of the tag name. The `is`
   * attribute is not among {@link attributes}: it decides the class of the element when it is created.
   */
  is?: string;
  /**
   * Span of the `is` attribute, when the element declares one.
   */
  isSpan?: Span;
  /**
   * The marker of the message the content of the element is, `<h1 i18n="meaning|description@@id">` (see
   * {@link I18nMarker}): its text and its interpolations, and the elements nested in it. The `i18n` attribute is not
   * among {@link attributes}: it marks the message, and is not written into the DOM. `undefined` when the element
   * is not marked.
   */
  i18n?: I18nMarker;
  /**
   * The markers of the messages the attributes of the element are, `<button i18n.title="…" title="Close">`: each
   * names the static attribute whose value is the message. The `i18n.<attribute>` attributes are not among
   * {@link attributes}. `undefined` when no attribute is marked.
   */
  i18nAttributes?: (I18nMarker & {
    /**
     * The name of the attribute marked, as the `i18n.` attribute writes it (`title` of `i18n.title`).
     */
    readonly attribute: string;
  })[];
  /**
   * The type arguments the element declares for the generic class of its web component, e.g. `string` and `number` in `<my-list(string, number)>`.
   */
  typeArguments?: DirectiveNode['typeArguments'];
  /**
   * Span of the tag name in the closing tag, e.g. `docs-search` in `</docs-search>`, `undefined` for a self-closing tag.
   */
  closeNameSpan?: Span;
  /**
   * The element ref naming the element, e.g. `#name` in `<input #name />`, if it declares one.
   */
  ref?: ElementRefNode;
  /**
   * Attribute nodes bound to this element.
   */
  attributes: AttributeNode[];
  /**
   * Classes toggled on this element, `class.name="{expression}"`.
   */
  classBindings: ClassBindingNode[];
  /**
   * Style properties set on this element, `style.name="{expression}"`.
   */
  styleBindings: StyleBindingNode[];
  /**
   * Parts exposed by this element, `part.name="{expression}"`.
   */
  partBindings: PartBindingNode[];
  /**
   * Event binding nodes attached to this element.
   */
  events: EventNode[];
  /**
   * Child AST nodes nested inside this element.
   */
  children: ASTNode[];
  /**
   * Conditional binding nodes attached to this element.
   */
  conditionalBindings: ConditionalBindingNode[];
  /**
   * Directive nodes applied to this element.
   */
  directives: DirectiveNode[];
  /**
   * Structural directive nodes deciding whether this element is rendered.
   */
  structuralDirectives: StructuralDirectiveNode[];
  /**
   * The HTML of the content of a standard `<template>` element, one declaring no template (`<template id="row">`):
   * static HTML, which the client assigns to the `innerHTML` of the element and the server writes as it is. Its
   * children stay in `children`, for the editor, but no code renders them. `undefined` for any other element.
   */
  content?: string;
}>
