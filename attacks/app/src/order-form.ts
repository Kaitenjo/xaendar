import { Provide, provideInitializer } from '@xaendar/di';
import { Router } from '@xaendar/router';

/**
 * A form giving what it holds a value of its own, in place of the one of the application.
 */
@Provide([{ token: Router, factory: () => 'the one of the form' as unknown as Router }])
class OrderForm extends HTMLFormElement {}

/**
 * An element that starts once its initializer ran.
 */
@Provide([provideInitializer(() => undefined)])
class ReadyBox extends HTMLElement {
  /**
   * Shows that the element started.
   */
  public connectedCallback(): void {
    this.textContent = 'ready';
  }
}

customElements.define('order-form', OrderForm, { extends: 'form' });
customElements.define('ready-box', ReadyBox);
