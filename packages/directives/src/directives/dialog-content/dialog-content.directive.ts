import { CustomDirective, Directive } from '@xaendar/core';

/**
 * Closes the dialog `openDialog` showed a component in once the component is destroyed, as it is with the owner of the
 * dialog. `openDialog` applies it: it is not one of the directives of the package.
 */
@Directive({
  selector: 'xdDialogContent'
})
export class DialogContentDirective extends CustomDirective<HTMLElement> {
  /**
   * The dialog.
   */
  private _dialog?: HTMLDialogElement;

  /**
   * Finds the dialog, which the component is no longer in once it is destroyed.
   */
  public onInit(): void {
    this._dialog = this.element.parentElement as HTMLDialogElement;
  }

  /**
   * Closes the dialog: one closed already stays as it is.
   */
  public onDestroy(): void {
    this._dialog!.close();
  }
}
