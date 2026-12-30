import type { NoArgsVoidFunction } from '@xaendar/types';

/**
 * The name of the element of the devtools: a custom element, told when it is removed from the page.
 */
const HOST_NAME = 'xaendar-devtools';

/**
 * The element of the devtools.
 */
export type DevtoolsHost = HTMLElement & {
  /**
   * Called once the element is removed or moved.
   */
  onRemoved?: NoArgsVoidFunction;
};

/**
 * Creates the element of the devtools, defining it the first time.
 *
 * @returns The element.
 */
export function createHost(): DevtoolsHost {
  if (!customElements.get(HOST_NAME)) {
    customElements.define(HOST_NAME, class extends HTMLElement implements DevtoolsHost {
      public onRemoved?: NoArgsVoidFunction;

      /**
       * Tells the devtools.
       */
      public disconnectedCallback(): void {
        this.onRemoved?.();
      }
    });
  }

  return document.createElement(HOST_NAME);
}

/**
 * Keeps the element of the devtools usable while the application shows a modal dialog, which makes what is out of it
 * inert and covers it: the element is moved into the last dialog open, and back into the page once they are closed.
 *
 * In the dialog it is a manual popover: a dialog with a `transform`, or cutting what overflows it, would hold it in its
 * box. `moveBefore` keeps the frame of the panel as it is in Chromium; Safari does not have it, and Firefox loads again a
 * frame in a shadow root moved so.
 */
export class DialogFollower {
  /**
   * The modal dialogs open, the last one opened last.
   */
  private readonly _dialogs = new Set<HTMLDialogElement>();

  /**
   * @param _element - The element of the devtools.
   */
  constructor(private readonly _element: DevtoolsHost) { }

  /**
   * Adds the element to the page and starts following the dialogs. `showModal` is wrapped, since the events of a dialog in
   * a shadow root do not reach the window; a button with `command="show-modal"` does not call it: its click tells.
   */
  public start(): void {
    const follower = this;
    const { prototype } = HTMLDialogElement;
    const { showModal } = prototype;
    prototype.showModal = function (this: HTMLDialogElement): void {
      showModal.call(this);
      follower._follow(this);
    };
    addEventListener('click', event => {
      const button = event.composedPath().find(target => target instanceof HTMLButtonElement);
      const dialog = button?.command === 'show-modal' ? button.commandForElement as HTMLDialogElement | null : null;
      if (dialog) {
        // It opens after the event
        setTimeout(() => dialog.matches(':modal') && this._follow(dialog));
      }
    }, true);
    // Removed with a dialog, or with what the dialog held; out of one, who removed it wanted so. Later than the removal:
    // an application emptying the dialog in a loop would never end
    this._element.onRemoved = () => queueMicrotask(() => this._dialogs.size && !this._element.isConnected && this.place());
    this.place();
  }

  /**
   * Puts the element where it can be used, over anything else: in the last modal dialog still open, else in the page.
   */
  public place(): void {
    for (const dialog of this._dialogs) {
      if (!dialog.matches(':modal')) {
        this._dialogs.delete(dialog);
      }
    }

    const dialog = Array.from(this._dialogs).at(-1);
    const parent = dialog ?? document.documentElement;
    const element = this._element;
    if (element.parentNode !== parent) {
      element.isConnected && typeof parent.moveBefore === 'function' ? parent.moveBefore(element, null) : parent.append(element);
    }

    if (dialog) {
      element.popover = 'manual';
      // Shown again to be over what was shown after it, the dialog included
      element.hidePopover();
      element.showPopover();
    } else {
      element.removeAttribute('popover');
    }
  }

  /**
   * Moves the element into a modal dialog just opened, until it closes.
   *
   * @param dialog - The dialog.
   */
  private _follow(dialog: HTMLDialogElement): void {
    this._dialogs.add(dialog);
    // `beforetoggle` comes before who closes the dialog removes it; `close` is for the browsers not sending it to a dialog
    dialog.addEventListener('beforetoggle', this._onClose);
    dialog.addEventListener('close', this._onClose);
    this.place();
  }

  /**
   * Leaves a dialog closing. A `close` coming late, the dialog open again, changes nothing.
   *
   * @param event - The event of the dialog.
   */
  private readonly _onClose = (event: Event): void => {
    if ((event as ToggleEvent).newState === 'closed') {
      this._dialogs.delete(event.currentTarget as HTMLDialogElement);
    }

    this.place();
  };
}
