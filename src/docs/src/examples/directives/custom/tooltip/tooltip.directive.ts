import { CustomDirective, Directive, Property, type InputSignal } from '@xaendar/core';

/**
 * Shows a tooltip above the element while the pointer is over it or while it has the focus.
 * The tooltip is appended to the body, so no ancestor can clip it.
 */
@Directive({ 
  selector: 'exTooltip' 
})
export class TooltipDirective extends CustomDirective<HTMLElement> {
  /**
   * The text of the tooltip.
   */
  @Property('')
  public accessor text!: InputSignal<string>;
  /**
   * The tooltip, created once and attached while it is shown.
   */
  private _tip: HTMLElement | undefined;
  /**
   * Shows the tooltip, above the element.
   */
  private readonly _show = (): void => {
    const tip = this._tip!;
    const box = this.element.getBoundingClientRect();
    tip.style.left = `${box.left + box.width / 2}px`;
    tip.style.top = `${box.top - 8}px`;
    document.body.append(tip);
  };
  /**
   * Hides the tooltip.
   */
  private readonly _hide = (): void => {
    this._tip?.remove();
  };

  /**
   * Creates the tooltip, keeps its text in sync and starts listening to the element. Not in `onInit`, which a server
   * runs too: there is no document there.
   */
  public afterRender(): void {
    const tip = this._tip = document.createElement('div');
    Object.assign(tip.style, {
      position: 'fixed',
      transform: 'translate(-50%, -100%)',
      padding: '0.3rem 0.55rem',
      borderRadius: '6px',
      background: '#191b26',
      color: '#ffffff',
      font: '0.8rem system-ui, sans-serif',
      pointerEvents: 'none',
      zIndex: '1000'
    });
    tip.setAttribute('role', 'tooltip');
    this.effect(() => {
      tip.textContent = this.text();
    });

    this.element.addEventListener('pointerenter', this._show);
    this.element.addEventListener('pointerleave', this._hide);
    this.element.addEventListener('focus', this._show);
    this.element.addEventListener('blur', this._hide);
  }

  /**
   * Hides the tooltip while the component holding the element is out of the page, removed by code.
   */
  public onDisconnect(): void {
    this._hide();
  }

  /**
   * Stops listening and removes the tooltip: it lives outside the element, so it would outlive it.
   */
  public onDestroy(): void {
    this.element.removeEventListener('pointerenter', this._show);
    this.element.removeEventListener('pointerleave', this._hide);
    this.element.removeEventListener('focus', this._show);
    this.element.removeEventListener('blur', this._hide);
    this._hide();
  }
}
