import { CustomDirective, Directive } from '@xaendar/core';

/**
 * Closes the dialog `openDialog` showed a component in once the component is destroyed or taken out of it, as it is with
 * the owner of the dialog: a view kept alive leaves no dialog over the page shown in its place. `openDialog` applies it:
 * it is not one of the directives of the package.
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
   * Closes the dialog, without an answer, unless the component is back at once: an owner moved with the DOM APIs is
   * removed and inserted again.
   */
  public onDisconnect(): void {
    queueMicrotask(() => {
      if (!this.element.isConnected) {
        this._dialog!.close();
      }
    });
  }

  /**
   * Closes the dialog: one closed already stays as it is.
   */
  public onDestroy(): void {
    this._dialog!.close();
  }
}
