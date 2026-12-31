import { CustomDirective, Directive, HostListener } from '@xaendar/core';

/**
 * Makes an element submit the form it is in, as a native submit button does: clicking the element submits the form,
 * and so does Enter in a field of the form. For buttons that are not native ones, such as `<ex-button>`, which know
 * nothing about forms.
 */
@Directive({ 
  selector: 'exSubmit' 
})
export class SubmitDirective extends CustomDirective<HTMLElement> {
  /**
   * The form the element is in.
  */
  private _form: HTMLFormElement | null = null;
  
  /**
   * Clicks the element on the `keydown` of Enter in a field of the form. Without a native submit button the browser
   * submits a form holding a single field on that `keydown`, before the `keyup`: the event is cancelled, so that it does
   * not submit it too, and so that a second element with this directive in the same form does not submit it again. A
   * key held down repeats its `keydown`, cancelled as well without clicking: the form is submitted once.
   *
   * @param event - The key pressed in the form.
   */
  private readonly _submitOnEnter = (event: KeyboardEvent): void => {
    if (event.key !== 'Enter' || event.isComposing || event.defaultPrevented || !(event.target instanceof HTMLInputElement)) {
      return;
    }

    event.preventDefault();
    if (!event.repeat) {
      this.element.click();
    }
  };

  /**
   * Submits the form, firing its `submit` event as a native submit button does.
   */
  @HostListener('click')
  public submit(): void {
    this._form?.requestSubmit();
  };

  /**
   * Finds the form and starts listening to it. Not in `onInit`, which a server runs too: an element has no `closest()`
   * there.
   */
  public afterRender(): void {
    this._form = this.element.closest('form');
    this._form?.addEventListener('keydown', this._submitOnEnter);
  }

  /**
   * Stops listening.
   */
  public onDestroy(): void {
    this._form?.removeEventListener('keydown', this._submitOnEnter);
    this._form = null;
  }
}
