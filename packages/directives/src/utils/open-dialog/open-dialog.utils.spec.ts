// @vitest-environment happy-dom
import type { InputSignal, Output } from '@xaendar/core';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import type { DialogOptions } from '../../types/dialog-options.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { _defineRender, _scope, createComponent, CustomDirective, CustomElement, Directive, Event: OutputEvent, Property, WebComponent } = await import('@xaendar/core');
const { effect, signal } = await import('@xaendar/reactivity');
const { openDialog } = await import('./open-dialog.utils');

/**
 * What the tests watch: the components and the directives destroyed.
 */
const destroyed = new Array<string>();

/**
 * A dialog answering with a boolean.
 */
@WebComponent({ selector: 'test-confirm', templateUrl: './x.html' })
class ConfirmComponent extends CustomElement {
  /**
   * The hook the next components answer in, none for the ones waiting for the user.
   */
  public static answersIn?: 'onInit' | 'afterRender';

  @Property('')
  public accessor heading!: InputSignal<string>;
  @OutputEvent()
  public accessor closed!: Output<boolean>;

  public onInit(): void {
    this._answerIn('onInit');
  }

  public afterRender(): void {
    this._answerIn('afterRender');
  }

  public onDestroy(): void {
    destroyed.push('confirm');
  }

  /**
   * Answers when the hook running is the one to answer in.
   */
  private _answerIn(hook: 'onInit' | 'afterRender'): void {
    if (ConfirmComponent.answersIn === hook) {
      this.closed.dispatch(true);
    }
  }
}

/**
 * A component without an answer, opening dialogs.
 */
@WebComponent({ selector: 'test-owner', templateUrl: './x.html' })
class OwnerComponent extends CustomElement { }

/**
 * A directive applied to the component of a dialog.
 */
@Directive({ selector: 'testMark' })
class MarkDirective extends CustomDirective<HTMLElement> {
  /**
   * The last directive applied.
   */
  public static last: MarkDirective;

  public onInit(): void {
    this.element.id = 'marked';
    MarkDirective.last = this;
  }
}

for (const component of [ConfirmComponent, OwnerComponent]) {
  _defineRender(component, function () {
    return _scope(null, { size: 5, nodes: 5 } as never);
  });
}

/**
 * The dialog open, and the component it shows.
 */
const dialogOf = () => document.querySelector('dialog')!;
const confirmOf = () => dialogOf().firstElementChild as ConfirmComponent;

afterEach(() => {
  document.body.replaceChildren();
  destroyed.length = 0;
  ConfirmComponent.answersIn = undefined;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('openDialog', () => {
  it('shows the component in a modal dialog, and gives the answer of its closed event', async () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    const answer = openDialog(ConfirmComponent, { properties: [{ heading: () => 'Delete?' }], directives: [MarkDirective] });
    expectTypeOf(answer).resolves.toEqualTypeOf<boolean | undefined>();

    expect(showModal).toHaveBeenCalledOnce();
    expect(confirmOf().heading()).toBe('Delete?');
    expect(confirmOf().id).toBe('marked');
    expect(dialogOf().outerHTML).toMatch(/^<dialog open="">/);
    confirmOf().closed.dispatch(false);

    await expect(answer).resolves.toBe(false);
    expect(document.querySelector('dialog')).toBeNull();
    expect(destroyed).toEqual(['confirm']);
  });

  it('opens one dialog from an effect, whatever signal the listeners of the focus it moves read', async () => {
    const expired = signal(true);
    const user = signal('ada');
    const heard = vi.fn(() => user());
    vi.spyOn(HTMLDialogElement.prototype, 'showModal').mockImplementation(heard);
    const stop = effect(() => {
      if (expired()) {
        void openDialog(ConfirmComponent);
      }
    });
    user.set('grace');
    await new Promise(resolve => setTimeout(resolve));
    stop();

    expect(heard).toHaveBeenCalledOnce();
    expect(document.querySelectorAll('dialog')).toHaveLength(1);
  });

  it('gives no answer when the dialog is closed without one, whatever its component holds dispatches', async () => {
    const answer = openDialog(ConfirmComponent, { label: 'Delete the file', dialogClass: 'wide', closedBy: 'any' });
    const dialog = dialogOf();
    expect([dialog.ariaLabel, dialog.className, dialog.getAttribute('closedby')]).toEqual(['Delete the file', 'wide', 'any']);

    const inner = confirmOf().appendChild(document.createElement('p'));
    inner.dispatchEvent(new CustomEvent('closed', { bubbles: true, detail: true }));
    // Composed out of the shadow root, the browsers give the component as its target, which happy-dom does not
    const composed = new CustomEvent('closed', { bubbles: true, composed: true, detail: true });
    Object.defineProperty(composed, 'target', { value: confirmOf() });
    confirmOf().shadowRoot!.appendChild(document.createElement('p')).dispatchEvent(composed);
    expect(dialog.open).toBe(true);
    dialog.close();
    await expect(answer).resolves.toBeUndefined();
  });

  it('gives the dialog the role and the description asked, before it is in the page, and neither without them', () => {
    const inserted = new Array<(string | null)[]>();
    vi.spyOn(document.body, 'append').mockImplementation(node => {
      const { role, ariaDescription } = node as HTMLDialogElement;
      inserted.push([role || null, ariaDescription ?? null]);
      document.body.appendChild(node as Node);
    });
    void openDialog(ConfirmComponent, { role: 'alertdialog', description: 'Delete report.pdf?' });
    void openDialog(ConfirmComponent, { label: 'Delete the file' });

    expect(inserted).toEqual([['alertdialog', 'Delete report.pdf?'], [null, null]]);
    expectTypeOf<DialogOptions<ConfirmComponent>['role']>().toEqualTypeOf<'dialog' | 'alertdialog' | undefined>();
  });

  it('gives the answer of a component dispatching it as it starts, without showing the dialog', async () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');

    for (const hook of ['onInit', 'afterRender'] as const) {
      ConfirmComponent.answersIn = hook;
      await expect(openDialog(ConfirmComponent)).resolves.toBe(true);
      expect(document.querySelector('dialog')).toBeNull();
    }

    expect(showModal).not.toHaveBeenCalled();
    expect(destroyed).toEqual(['confirm', 'confirm']);
  });

  it('gives the focus to the element with autofocus of the component when the browser leaves it to the dialog', () => {
    // Firefox and Safari do not look in the shadow root of the component; Chromium does, the focus being there already
    let focused: 'dialog' | 'opener' = 'dialog';
    vi.spyOn(HTMLDialogElement.prototype, 'showModal').mockImplementation(function (this: HTMLDialogElement) {
      this.open = true;
      this.tabIndex = -1;
      confirmOf().shadowRoot!.innerHTML = '<button>Cancel</button><input autofocus>';
      (focused === 'dialog' ? this : opener).focus();
    });
    const opener = document.body.appendChild(document.createElement('button'));

    openDialog(ConfirmComponent);
    expect(confirmOf().shadowRoot!.activeElement?.localName).toBe('input');
    dialogOf().remove();

    focused = 'opener';
    openDialog(ConfirmComponent);
    expect(document.activeElement).toBe(opener);
  });

  it('closes the dialog on a click outside where the browser has no closedby, not on a selection ending there', async () => {
    const answer = openDialog(ConfirmComponent, { closedBy: 'any' });
    const dialog = dialogOf();
    vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue({ left: 10, right: 90, top: 10, bottom: 90 } as DOMRect);
    const press = (clientX: number, clientY: number, target: Element = dialog) => target.dispatchEvent(new MouseEvent('pointerdown', { clientX, clientY, bubbles: true }));
    const click = (clientX: number, clientY: number, target: Element = dialog) => target.dispatchEvent(new MouseEvent('click', { clientX, clientY, bubbles: true }));

    press(50, 50);
    click(5, 50);
    press(5, 50);
    click(50, 50);
    press(0, 0, confirmOf());
    click(0, 0, confirmOf());
    expect(dialog.open).toBe(true);
    for (const [x, y] of [[95, 50], [50, 5], [50, 95]]) {
      press(x, y);
      dialog.dispatchEvent(new MouseEvent('click', { clientX: 50, clientY: 50 }));
      expect(dialog.open).toBe(true);
    }

    click(50, 95);
    await expect(answer).resolves.toBeUndefined();
  });

  it('keeps the dialog on Escape with closedBy none where the browser has no closedby, and only then', async () => {
    const cancel = (dialog: HTMLDialogElement) => dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    openDialog(ConfirmComponent, { closedBy: 'none' });
    expect(cancel(dialogOf())).toBe(false);
    dialogOf().remove();
    openDialog(ConfirmComponent, { closedBy: 'closerequest' });
    expect(cancel(dialogOf())).toBe(true);
    dialogOf().remove();

    // A browser knowing the attribute applies it by itself
    Object.defineProperty(HTMLDialogElement.prototype, 'closedBy', { value: 'none', configurable: true });
    try {
      openDialog(ConfirmComponent, { closedBy: 'none' });
      expect(cancel(dialogOf())).toBe(true);
    } finally {
      delete (HTMLDialogElement.prototype as { closedBy?: string }).closedBy;
    }
  });

  it('closes the dialog without an answer once its owner is destroyed', async () => {
    const { element, destroy } = createComponent(OwnerComponent, { target: document.body });
    const answer = openDialog(OwnerComponent, { owner: element });
    expectTypeOf(answer).resolves.toEqualTypeOf<undefined>();
    expect(dialogOf().open).toBe(true);

    destroy();
    await expect(answer).resolves.toBeUndefined();
    expect(document.querySelector('dialog')).toBeNull();
  });

  it('closes the dialog without an answer, removed with no exit, once its owner leaves the page kept alive, not when it is moved', async () => {
    const { element } = createComponent(OwnerComponent, { target: document.body });
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({ transitionProperty: 'opacity', transitionDuration: '0.2s' } as CSSStyleDeclaration);
    const answer = openDialog(ConfirmComponent, { owner: element });
    document.body.prepend(element);
    await Promise.resolve();
    expect([dialogOf().open, confirmOf().isConnected]).toEqual([true, true]);

    element.remove();
    await expect(answer).resolves.toBeUndefined();
    expect(document.querySelector('dialog')).toBeNull();
    expect(destroyed).toEqual(['confirm']);
  });

  it('shows no dialog for an owner, a component or a directive, already out of the page', async () => {
    const { element } = createComponent(OwnerComponent, { target: document.body, directives: [MarkDirective] });
    element.remove();

    await expect(openDialog(ConfirmComponent, { owner: element })).resolves.toBeUndefined();
    await expect(openDialog(ConfirmComponent, { owner: MarkDirective.last })).resolves.toBeUndefined();
    expect(document.querySelector('dialog')).toBeNull();
    expect(destroyed).toEqual([]);
  });

  it('makes its component find the services of its owner, a component or the element of a directive', async () => {
    const OWNER = Symbol.for('xaendar.owner');
    const { element } = createComponent(OwnerComponent, { target: document.body, directives: [MarkDirective] });
    for (const owner of [element, MarkDirective.last, undefined]) {
      const answer = openDialog(ConfirmComponent, { owner });
      expect((confirmOf() as unknown as Record<symbol, unknown>)[OWNER]).toBe(owner && element);
      dialogOf().close();
      await answer;
    }

    expect((globalThis as Record<symbol, unknown>)[OWNER]).toBe(true);
  });

  it('keeps the dialog closed, inert, until its exit ends, having answered already', async () => {
    const answer = openDialog(ConfirmComponent);
    const dialog = dialogOf();
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({ transitionProperty: 'opacity', transitionDuration: '0.2s' } as CSSStyleDeclaration);
    vi.useFakeTimers();

    confirmOf().closed.dispatch(true);
    await expect(answer).resolves.toBe(true);
    expect([dialog.isConnected, dialog.inert, destroyed]).toEqual([true, true, []]);
    vi.advanceTimersByTime(1000);
    expect([dialog.isConnected, destroyed]).toEqual([false, ['confirm']]);
  });

  it('leaves no dialog when the component cannot be created', async () => {
    await expect(openDialog(class extends CustomElement { })).rejects.toThrow();
    expect(document.querySelector('dialog')).toBeNull();
  });
});
