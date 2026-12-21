import type { LayoutAttribute } from './layout-attribute.type';
import type { LayoutComment } from './layout-comment.type';
import type { LayoutConditionalBinding } from './layout-conditional-binding.type';
import type { LayoutDirective } from './layout-directive.type';
import type { LayoutElementRef } from './layout-element-ref.type';
import type { LayoutEvent } from './layout-event.type';
import type { LayoutTemplateDeclaration } from './layout-template-declaration.type';

/**
 * What an opening tag, the parentheses of a directive or the braces of a conditional binding hold: the bindings, and
 * the comments written among them.
 */
export type LayoutItem = LayoutElementRef | LayoutTemplateDeclaration | LayoutAttribute | LayoutEvent | LayoutDirective | LayoutConditionalBinding | LayoutComment;
