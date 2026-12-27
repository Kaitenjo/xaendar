import { CustomElement, Model, WebComponent, type ModelSignal } from '@xaendar/core';

/** The rating of who chose none: a constant, not a literal of the decorator. */
const NONE = 0;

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
  @Model(NONE)
  public accessor value!: ModelSignal<number>;
}
