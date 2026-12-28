// @vitest-environment happy-dom
import type { InputSignal, Output } from '@xaendar/core';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { _defineRender, _scope, createComponent, CustomDirective, CustomElement, Directive, Event: OutputEvent, Property, WebComponent } = await import('@xaendar/core');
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
  @Property('')
  public accessor heading!: InputSignal<string>;
  @OutputEvent()
  public accessor closed!: Output<boolean>;

  public onDestroy(): void {
    destroyed.push('confirm');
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
  public onInit(): void {
    this.element.id = 'marked';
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

  it('gives no answer when the dialog is closed without one, whatever its component holds dispatches', async () => {
    const answer = openDialog(ConfirmComponent, { label: 'Delete the file', dialogClass: 'wide', closedBy: 'any' });
    const dialog = dialogOf();
    expect([dialog.ariaLabel, dialog.className, dialog.getAttribute('closedby')]).toEqual(['Delete the file', 'wide', 'any']);

    const inner = confirmOf().appendChild(document.createElement('p'));
    inner.dispatchEvent(new CustomEvent('closed', { bubbles: true, detail: true }));
    expect(dialog.open).toBe(true);
    dialog.close();
    await expect(answer).resolves.toBeUndefined();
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
