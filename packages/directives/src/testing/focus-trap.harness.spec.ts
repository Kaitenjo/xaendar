// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { _defineRender, _scope, CustomElement, WebComponent } = await import('@xaendar/core');
const { activeElement, createFixture, destroyFixtures, focus } = await import('@xaendar/core/testing');
const { FocusTrapDirective } = await import('../directives/focus-trap/focus-trap.directive');
const { focusTrapHarness } = await import('./focus-trap.harness');

/**
 * A component projecting its children into the slot of its shadow root, as a dialog does: the spec applies
 * `@@focusTrap` to it, as a template would to its element.
 */
@WebComponent({ selector: 'x-focus-trap-harness-host', templateUrl: './x.html' })
class Host extends CustomElement { }
_defineRender(Host, function (this: InstanceType<typeof Host>) {
  this.shadowRoot!.appendChild(document.createElement('slot'));
  return _scope(null, { size: 5, nodes: 5 } as never);
});

/**
 * Finds an element of the document by its id.
 */
const byId = (id: string) => document.getElementById(id)!;

/**
 * Mounts the host applying `@@focusTrap`, active or not, holding three fields, after a button holding the focus, and
 * creates its harness.
 */
async function mount(active = true) {
  const opener = document.body.appendChild(document.createElement('button'));
  opener.id = 'opener';
  focus(opener);
  const template = document.createElement('template');
  template.innerHTML = '<button id="first">first</button><input id="middle"><button id="last">last</button>';
  const fixture = createFixture(Host, {
    directives: [{ directive: FocusTrapDirective, properties: [{ active: () => active }] }],
    content: [template.content]
  });
  return { opener, fixture, harness: await focusTrapHarness(fixture.element) };
}

describe('focusTrapHarness', () => {
  afterEach(() => {
    destroyFixtures();
    document.body.replaceChildren();
  });

  it('rejects for an element @@focusTrap is not applied to', async () => {
    const plain = document.body.appendChild(document.createElement('div'));

    await expect(focusTrapHarness(plain)).rejects.toThrow('focusTrapHarness: @@focusTrap is not applied to <div>');
  });

  it('resolves once the trap focused its first element', async () => {
    const { fixture, harness } = await mount();

    expect(harness.container).toBe(fixture.element);
    expect(harness.directive).toBeInstanceOf(FocusTrapDirective);
    expect(harness.isActive()).toBe(true);
    expect(activeElement()).toBe(byId('first'));
    expect(harness.holdsFocus()).toBe(true);
    expect(harness.tabbables()).toEqual([byId('first'), byId('middle'), byId('last')]);
  });

  it('goes round the elements of the container with Tab and Shift+Tab', async () => {
    const { harness } = await mount();

    expect(await harness.tab()).toBe(byId('middle'));
    expect(await harness.tab()).toBe(byId('last'));
    expect(await harness.tab()).toBe(byId('first'));
    expect(await harness.shiftTab()).toBe(byId('last'));
    expect(await harness.shiftTab()).toBe(byId('middle'));
  });

  it('brings back a focus moving outside the container', async () => {
    const { opener, harness } = await mount();

    expect(await harness.focusOutside(opener)).toBe(byId('first'));
    expect(harness.holdsFocus()).toBe(true);
  });

  it('lets the focus leave an inactive trap, the Tab key past the last element leaving the page', async () => {
    const { opener, harness } = await mount(false);

    expect(harness.isActive()).toBe(false);
    expect(activeElement()).toBe(opener);
    expect(harness.holdsFocus()).toBe(false);
    expect(await harness.tab()).toBe(byId('first'));
    expect(await harness.shiftTab()).toBe(opener);
    expect(await harness.focusOutside(byId('last'))).toBe(byId('last'));
    expect(await harness.tab()).toBeNull();
    expect(activeElement()).toBe(document.body);
    expect(await harness.focusOutside(opener)).toBe(opener);
  });
});
