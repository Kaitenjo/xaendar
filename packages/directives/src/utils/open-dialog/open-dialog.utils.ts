import { createComponent, type CreateComponentOptions, type CustomDirective, type CustomElement } from '@xaendar/core';
import { untracked } from '@xaendar/reactivity';
import type { Constructor } from '@xaendar/types';
import { DialogContentDirective } from '../../directives/dialog-content/dialog-content.directive';
import { AnimationEnd } from '../../models/animation-end/animation-end.model';
import type { DialogOptions } from '../../types/dialog-options.type';
import type { DialogValue } from '../../types/dialog-value.type';
import { readAnimationTimes } from '../css-animation/css-animation.utils';
import { focusInitial } from '../initial-focus/initial-focus.utils';

/**
 * Shows a component in a modal `<dialog>` of the browser, at the end of the body, and waits for its answer: the value the
 * component dispatches with its `closed` event, which closes the dialog. A component answering as it starts, having
 * nothing to ask, is not shown. The first element of the component with `autofocus`, or the first one the Tab key
 * reaches, gets the focus; the browser keeps it inside, makes the rest of the page inert and gives the focus back.
 *
 * The component finds the services of `@xaendar/di` its owner finds, the ones the owner provides included.
 *
 * The component is destroyed once the dialog is closed, after the transition or the animation its exit runs, if any. The
 * dialog an owner leaving the page closes is removed at once. The stylesheet of the document styles the dialog and its
 * `::backdrop`.
 *
 * It is called in the browser, by the code of an event: the server shows no dialog.
 *
 * @example
 * ```ts
 * // confirm-dialog.xd.component.ts: @Event() public accessor closed!: Output<boolean>;
 * const confirmed = await openDialog(ConfirmDialog, {
 *   owner: this,
 *   role: 'alertdialog',
 *   label: 'Delete the file',
 *   description: `${this.file()} will be deleted for good.`,
 *   properties: [{ file: () => this.file() }]
 * });
 * if (confirmed) { … }
 * ```
 *
 * @template Component - The component shown.
 * @template Directives - The custom directives applied to the component.
 * @param component - The class of the component, decorated with `@WebComponent`.
 * @param options - The owner of the dialog, the bindings of the component as `createComponent` takes them, and how the
 *   dialog is.
 * @returns A promise of the answer, as soon as the dialog is closed: `undefined` when the user, or the owner, closed it
 *   without one, or when the owner is out of the page already, which shows no dialog. It rejects when the component cannot
 *   be created (see `createComponent`).
 */
export async function openDialog<Component extends CustomElement, const Directives extends readonly CustomDirective[] = []>(component: Constructor<Component>, options: DialogOptions<Component, Directives> = {}): Promise<DialogValue<Component> | undefined> {
  const { label, role, description, dialogClass, closedBy, directives, ...creation } = options;
  const { owner } = creation;
  const opener = owner instanceof HTMLElement ? owner : owner?.element;
  // Left during an `await` before the call, the page of the owner shows nothing over the one in its place
  if (opener && !opener.isConnected) {
    return undefined;
  }

  const dialog = document.createElement('dialog');
  if (label) {
    dialog.ariaLabel = label;
  }

  if (role) {
    dialog.role = role;
  }

  if (description) {
    dialog.ariaDescription = description;
  }

  if (dialogClass) {
    dialog.className = dialogClass;
  }

  if (closedBy) {
    dialog.setAttribute('closedby', closedBy);
    if (!('closedBy' in dialog)) {
      closeWithoutClosedBy(dialog, closedBy);
    }
  }

  document.body.append(dialog);
  let answer: DialogValue<Component> | undefined;
  let answered = false;
  // On the dialog, before its component is created, which may answer as it starts, and in the capture: the event does not
  // bubble. The path tells the one of an element inside the component, whose target is the component when it is composed
  dialog.addEventListener('closed', event => {
    if ((event.composedPath()[0] as Node).parentNode === dialog) {
      answer = (event as CustomEvent<DialogValue<Component>>).detail;
      answered = true;
      dialog.close();
    }
  }, true);
  try {
    const { element, destroy } = createComponent(component, Object.assign(creation, {
      target: dialog,
      directives: [...directives as [] ?? [], DialogContentDirective]
    }) as unknown as CreateComponentOptions<Component>);
    if (!answered) {
      // The listeners of the focus run at once: an effect opening the dialog would open another when a signal they read changes
      untracked(() => {
        dialog.showModal();
        // Only Chromium looks for the element to focus in the shadow root of the component
        if (document.activeElement === dialog) {
          focusInitial(dialog, true);
        }
      });

      await new Promise(resolve => dialog.addEventListener('close', resolve, { once: true }));
    }

    leave(dialog, element, destroy);
  } catch (error) {
    dialog.remove();
    throw error;
  }

  return answer;
}

/**
 * Closes a dialog as its `closedby` asks in a browser which does not know the attribute (Safari before 27.3), where
 * Escape closes it and a click outside does not.
 *
 * @param dialog - The dialog, not open yet.
 * @param closedBy - What closes it.
 */
function closeWithoutClosedBy(dialog: HTMLDialogElement, closedBy: DialogOptions<CustomElement>['closedBy']): void {
  if (closedBy === 'none') {
    dialog.addEventListener('cancel', event => event.preventDefault());
  } else if (closedBy === 'any') {
    // Pressed outside too: a text selected from the dialog to its outside ends with a click there
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', event => pressedOutside = isOutside(dialog, event));
    // The click, not the press, whose click would reach the page behind the dialog closed
    dialog.addEventListener('click', event => pressedOutside && isOutside(dialog, event) && dialog.close());
  }
}

/**
 * Tells whether an event of the pointer happened outside a modal dialog: on its `::backdrop`, whose events have the
 * dialog as their target, as the ones of its own box do.
 *
 * @param dialog - The dialog.
 * @param event - The event.
 * @returns `true` when it did.
 */
function isOutside(dialog: HTMLDialogElement, event: MouseEvent): boolean {
  const { left, right, top, bottom } = dialog.getBoundingClientRect();
  return event.target === dialog && (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom);
}

/**
 * Removes a dialog closed, once the transitions and the animations of its exit end: at once when its component left it
 * with the owner, not to show it empty.
 *
 * @param dialog - The dialog, inert meanwhile.
 * @param element - Its component.
 * @param destroy - Destroys its component.
 */
function leave(dialog: HTMLDialogElement, element: Element, destroy: () => void): void {
  const remove = (): void => {
    destroy();
    dialog.remove();
  };
  if (!element.isConnected) {
    remove();
    return;
  }

  dialog.inert = true;
  const times = readAnimationTimes(dialog);
  times.end === 0 ? remove() : AnimationEnd.wait(dialog, times, remove);
}
