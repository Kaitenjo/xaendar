import type { BindingSite } from './binding-site.type';
import type { BlockPosition } from './block-position.type';
import type { _BoundTemplate } from './bound-template.type';
import type { TemplateExpression } from './template-expression.type';
import type { _Template } from './template.type';

/**
 * A `@render` calling an expression (`@render rowTemplate()(item)`), the value of an input or of a query holding a
 * template passed by another component, as `_renderTemplateRef` renders it: a constant of the module of the template,
 * shared by every instance of the scope holding it. It is a block, since the template may change: its container holds the
 * instance and the template it renders.
 */
export type RenderTemplateRefConfig = BindingSite & BlockPosition & {
  /**
   * Computes the template: a function of the module of the template, called with the component and the context, returning
   * the template as a value (see `_BoundTemplate`), or `null` or `undefined` to render nothing. A change of the template
   * replaces the instance.
   */
  readonly ref: TemplateExpression<_BoundTemplate<_Template> | null | undefined>;
  /**
   * Computes the values of the arguments, as the one of `RenderTemplateConfig`. Left out when the `@render` passes none.
   */
  readonly args?: TemplateExpression<unknown[]>;
};
