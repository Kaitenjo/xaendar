import { CustomElement, Event, Property, WebComponent, type InputSignal, type Output } from '@xaendar/core';

/**
 * The content of a dialog asking to confirm the removal of a file.
 */
@WebComponent({
  selector: 'ex-confirm-dialog',
  styleUrl: './confirm-dialog.css',
  templateUrl: './confirm-dialog.xd.component.html'
})
export class ConfirmDialogComponent extends CustomElement {
  /**
   * The name of the file.
   */
  @Property.required()
  public accessor file!: InputSignal<string>;

  /**
   * The answer, which closes the dialog.
   */
  @Event()
  public accessor closed!: Output<boolean>;
}
