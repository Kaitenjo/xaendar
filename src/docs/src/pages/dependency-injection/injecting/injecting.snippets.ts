import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `order-summary.xd.component.ts`, the three ways of injecting in a component, shown by the "Injecting
 * values" page.
 */
export const INJECTION_WAYS: SourceFile = {
  name: 'order-summary.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject, inject } from '@xaendar/di';
import { CartService } from './cart.service';
import { Logger } from './logger';

@WebComponent({
  selector: 'ex-order-summary',
  templateUrl: './order-summary.xd.component.html'
})
export class OrderSummaryComponent extends CustomElement {
  /**
   * Looked up from this element at the first read, in the template or in onInit, then kept.
   */
  @Inject(CartService)
  public accessor cart!: CartService;

  // Throws: no provider is creating a value while an element is constructed
  // private readonly _logger = inject(Logger);
  // Throws: the element is not connected yet, while its fields are initialized
  // private readonly _logger = inject(this, Logger);

  public checkout(): void {
    // Connected: looked up from this element, at each call
    inject(this, Logger).log(\`Checkout of \${this.cart.count()} items\`);
  }
}`
};

/**
 * The snippet `cart-total.directive.ts`, a directive injecting from its element, shown by the "Injecting values" page.
 */
export const DIRECTIVE_INJECT: SourceFile = {
  name: 'cart-total.directive.ts',
  lang: 'ts',
  code: `import { CustomDirective, Directive } from '@xaendar/core';
import { inject } from '@xaendar/di';
import { CartService } from './cart.service';

@Directive({
  selector: 'cartTotal'
})
export class CartTotalDirective extends CustomDirective<HTMLElement> {
  public onInit(): void {
    // A directive is not a node: it looks up from its element, connected by now
    const cart = inject(this.element, CartService);
    this.effect(() => {
      this.element.textContent = cart.total().toFixed(2);
    });
  }
}`
};
