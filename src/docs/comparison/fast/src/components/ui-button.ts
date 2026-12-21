import { attr, FASTElement, html } from '@microsoft/fast-element';
import styles from '../../../shared/button.css?inline';

/**
 * The button of the page: its content is projected, its click is the native one.
 */
export class UiButton extends FASTElement {
  /**
   * `primary` or `secondary`.
   */
  declare public variant: 'primary' | 'secondary';

  public constructor() {
    super();
    this.variant = 'secondary';
  }
}

attr(UiButton.prototype, 'variant');
UiButton.define({
  name: 'ui-button',
  template: html<UiButton>`<button class="ui-button ui-button--${x => x.variant}" type="button"><slot></slot></button>`,
  styles
});
