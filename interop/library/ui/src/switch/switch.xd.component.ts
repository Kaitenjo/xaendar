import { CustomElement, Model, WebComponent, type ModelSignal } from '@xaendar/core';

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
