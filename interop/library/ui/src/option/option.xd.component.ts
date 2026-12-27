import { CustomElement, Model, WebComponent, type ModelSignal } from '@xaendar/core';

/** An option of a group, which its event reaches. */
@WebComponent({
  selector: 'ui-option',
  styleUrl: './option.xd.component.css',
  templateUrl: './option.xd.component.html'
})
export class OptionComponent extends CustomElement {
  /** Whether it is the one chosen. */
  @Model(false, { event: { bubbles: true } })
  public accessor selected!: ModelSignal<boolean>;
}
