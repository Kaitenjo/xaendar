import { CustomElement, Model, WebComponent, type ModelSignal } from '@xaendar/core';

/** A rating, a field of a form for the browser: its attribute `disabled` disables it, without an input. */
@WebComponent({
  selector: 'ui-rating',
  styleUrl: './rating.xd.component.css',
  templateUrl: './rating.xd.component.html'
})
export class RatingComponent extends CustomElement {
  /** @internal */
  public static readonly formAssociated = true;

  /** The rating, 0 for none. */
  @Model(0)
  public accessor value!: ModelSignal<number>;
}
