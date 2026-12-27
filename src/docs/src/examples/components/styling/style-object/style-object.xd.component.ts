import { CustomElement, WebComponent } from '@xaendar/core';
import { computed, signal } from '@xaendar/reactivity';

/**
 * Gives the same styles to an element as an object, with `@@style`, and as a string, bound to `style`.
 */
@WebComponent({
  selector: 'ex-style-object',
  styleUrl: './style-object.css',
  templateUrl: './style-object.xd.component.html'
})
export class StyleObjectComponent extends CustomElement {
  /**
   * The styles, as an object.
   */
  public readonly styles = signal({ color: '#d32f2f', 'font-weight': '700' });
  /**
   * The same styles, as a string.
   */
  public readonly css = computed(() => this._computeCss());
  /**
   * The `style` attribute of each paragraph, as it is in the DOM.
   */
  public readonly attributesProp = signal<(string | null)[]>([]);

  /**
   * Reads the attributes of the two paragraphs, which the template always renders.
   */
  public afterRender(): void {
    const samples = this.shadowRoot!.querySelectorAll('.sample');
    this.attributesProp.set(Array.from(samples, sample => sample.getAttribute('style')));
  }

  /**
   * Computes the value of `css`.
   *
   * @returns The same styles, as a string.
   */
  private _computeCss(): string {
    return Object.entries(this.styles()).map(([name, value]) => `${name}: ${value}`).join('; ');
  }
}
