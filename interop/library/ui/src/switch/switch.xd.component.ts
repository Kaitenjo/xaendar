import { CustomElement, Model, WebComponent } from '@xaendar/core';
import type { ModelSignal } from '@xaendar/core/signals';

/** A switch. */
@WebComponent({
  selector: 'ui-switch',
  styleUrl: './switch.xd.component.css',
  templateUrl: './switch.xd.component.html'
})
export class SwitchComponent extends CustomElement {
  /** Whether it is on. */
  @Model(false)
  public accessor checked!: ModelSignal<boolean>;

  public toggle(): void {
    this.checked.set(!this.checked());
  }
}
