import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/core/signals';
import type { MeterComponent } from './meter.xd.component';

/**
 * Renders a meter with a static value, then writes and removes its attributes, as code outside Xaendar would do.
 */
@WebComponent({
  selector: 'ex-attribute-inputs',
  styleUrl: './attribute-inputs.css',
  templateUrl: './attribute-inputs.xd.component.html'
})
export class AttributeInputsComponent extends CustomElement {
  /**
   * The attributes of the meter, as they are in the DOM.
   */
  public readonly attributesText = signal('value="3"');

  /**
   * Writes the value attribute of the meter.
   */
  public writeValue(): void {
    this._meter().setAttribute('value', '7');
    this._readAttributes();
  }

  /**
   * Adds or removes the compact attribute of the meter.
   */
  public toggleCompact(): void {
    this._meter().toggleAttribute('compact');
    this._readAttributes();
  }

  /**
   * Removes the value attribute of the meter, which resets its input to the default.
   */
  public removeValue(): void {
    this._meter().removeAttribute('value');
    this._readAttributes();
  }

  /**
   * Reads the attributes of the meter.
   */
  private _readAttributes(): void {
    this.attributesText.set([...this._meter().attributes].map(({ name, value }) => `${name}="${value}"`).join(' ') || 'none');
  }

  /**
   * Finds the meter, which the template always renders.
   *
   * @returns The meter.
   */
  private _meter(): MeterComponent {
    return this.shadowRoot!.querySelector<MeterComponent>('ex-meter')!;
  }
}
