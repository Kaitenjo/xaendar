import { Component, h, Prop } from '@stencil/core';

/**
 * The button of the page: its content is projected, its click is the native one.
 */
@Component({
  tag: 'ui-button',
  styleUrl: '../../../shared/button.css',
  shadow: true
})
export class UiButton {
  /**
   * `primary` or `secondary`.
   */
  @Prop() public variant: 'primary' | 'secondary' = 'secondary';

  public render() {
    return <button class={`ui-button ui-button--${this.variant}`} type="button"><slot /></button>;
  }
}
