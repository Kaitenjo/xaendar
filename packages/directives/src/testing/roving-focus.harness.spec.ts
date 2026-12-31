// @vitest-environment happy-dom
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { _defineRender, _scope, CustomElement, WebComponent } = await import('@xaendar/core');
const { activeElement, createFixture, destroyFixtures, focus, whenStable } = await import('@xaendar/core/testing');
const { RovingFocusDirective } = await import('../directives/roving-focus/roving-focus.directive');
const { rovingFocusHarness } = await import('./roving-focus.harness');

/**
 * A component projecting its children into the slot of its shadow root, as a widget of tabs does: the spec applies
 * `@@rovingFocus` to it, as a template would to its element.
 */
@WebComponent({ selector: 'x-roving-harness-host', templateUrl: './x.html' })
class Host extends CustomElement { }
_defineRender(Host, function (this: InstanceType<typeof Host>) {
  this.shadowRoot!.appendChild(document.createElement('slot'));
  return _scope(null, { size: 5, nodes: 5 } as never);
});

/**
 * Parses HTML into the content of a fixture.
 */
function content(html: string): Node[] {
  const template = document.createElement('template');
  template.innerHTML = html;
  return [template.content];
}

/**
 * Mounts the host applying `@@rovingFocus` with the orientation given to it, holding the HTML given, after a button
 * outside of it holding the focus, and creates its harness once the group wrote the `tabindex` of its items.
 */
async function mount(html: string, orientation: 'horizontal' | 'vertical' = 'horizontal', target?: Element) {
  const fixture = createFixture(Host, {
    target,
    directives: [{ directive: RovingFocusDirective, properties: [{ orientation: () => orientation }] }],
    content: content(html)
  });
  await whenStable();
  return { fixture, harness: rovingFocusHarness(fixture.element) };
}

/**
 * Finds an element of the document by its id: the items are the light children of the host, which `fixture.query`
 * does not search (it searches the shadow root).
 */
const byId = (id: string) => document.getElementById(id)!;

/**
 * Appends a button outside of the group to the body and focuses it.
 */
function focusOutside(): HTMLButtonElement {
  const outside = document.body.appendChild(document.createElement('button'));
  focus(outside);
  return outside;
}

const TABS = '<button role="tab" id="one">1</button><button role="tab" id="two" aria-selected="true">2</button><div><button role="tab" id="three">3</button></div>';

describe('rovingFocusHarness', () => {
  afterEach(() => {
    destroyFixtures();
    document.body.replaceChildren();
  });

  it('throws for an element @@rovingFocus is not applied to, naming it', () => {
    const plain = document.body.appendChild(document.createElement('div'));
    const named = document.body.appendChild(document.createElement('ul'));
    named.id = 'menu';

    expect(() => rovingFocusHarness(plain)).toThrow('rovingFocusHarness: @@rovingFocus is not applied to <div>');
    expect(() => rovingFocusHarness(named)).toThrow('rovingFocusHarness: @@rovingFocus is not applied to <ul id="menu">');
  });

  it('gives the container, the directive, the items, the active one and the single stop of the Tab key', async () => {
    const { fixture, harness } = await mount(TABS);
    const [one, two, three] = ['one', 'two', 'three'].map(byId);

    expect(harness.container).toBe(fixture.element);
    expect(harness.directive).toBeInstanceOf(RovingFocusDirective);
    expect(harness.directive.orientation()).toBe('horizontal');
    expect(harness.items()).toEqual([one, two, three]);
    expect(harness.active()).toBe(two);
    expect(harness.tabStops()).toEqual([two]);
  });

  it('gives as the stop of Tab an item delegating its focus to its shadow root', async () => {
    const { harness } = await mount('<x-button role="tab" id="one"></x-button><x-button role="tab" id="two"></x-button>');
    for (const id of ['one', 'two']) {
      const root = byId(id).attachShadow({ mode: 'open', delegatesFocus: true });
      root.innerHTML = '<button>b</button>';
      // happy-dom drops the option
      Object.defineProperty(root, 'delegatesFocus', { value: true });
    }

    expect(harness.tabStops()).toEqual([byId('one')]);
  });

  it('leaves out of the items the disabled, hidden and inert ones, and the ones of a group nested in the container', async () => {
    const { harness } = await mount(`
      <button role="tab" id="one">1</button>
      <button role="tab" disabled>2</button>
      <button role="tab" aria-disabled="true">3</button>
      <button role="tab" hidden>4</button>
      <div inert><button role="tab">5</button></div>
      <button role="tab" style="display: none">6</button>
      <div id="nested"></div>
    `);
    const { harness: nested } = await mount('<button role="tab" id="inner">i</button>', 'vertical', byId('nested'));

    expect(harness.items()).toEqual([byId('one')]);
    expect(harness.tabStops()).toEqual([byId('one')]);
    expect(nested.items()).toEqual([byId('inner')]);
    expect(nested.active()).toBe(byId('inner'));
  });

  it('gives the items of a form with a field named parentElement, which the browser gives in place of its parent', async () => {
    const { harness } = await mount('<form><button role="tab" id="one">1</button><input></form>');
    const form = document.querySelector('form')!;
    // The one of happy-dom walks up through the property of the form
    const shown = vi.spyOn(Element.prototype, 'checkVisibility').mockReturnValue(true);
    onTestFinished(() => shown.mockRestore());
    Object.defineProperty(form, 'parentElement', { configurable: true, value: form.querySelector('input') });

    expect(harness.items()).toEqual([byId('one')]);
  });

  it('gives the selected item as the active one again once the focus leaves the group', async () => {
    const { harness } = await mount(TABS);
    await harness.focusItem(0);
    expect(harness.active()).toBe(byId('one'));

    focusOutside();
    expect(harness.active()).toBe(byId('two'));
  });

  it('presses keys on the active item, focusing it first when the focus is outside the group', async () => {
    const { harness } = await mount(TABS);
    focusOutside();

    const event = await harness.press('arrowright');

    expect(event.defaultPrevented).toBe(true);
    expect(activeElement()).toBe(byId('three'));
    expect(harness.active()).toBe(byId('three'));
    expect(harness.tabStops()).toEqual([byId('three')]);

    await harness.press('home');
    expect(activeElement()).toBe(byId('one'));
    await harness.press('end');
    expect(activeElement()).toBe(byId('three'));
    expect((await harness.press('arrowdown')).defaultPrevented).toBe(false);
    expect(activeElement()).toBe(byId('three'));
  });

  it('swaps the arrow keys in a right-to-left text, given by the style in happy-dom', async () => {
    const { fixture, harness } = await mount(TABS);
    fixture.element.style.direction = 'rtl';

    await harness.press('arrowright');
    expect(activeElement()).toBe(byId('one'));
    await harness.press('arrowleft');
    expect(activeElement()).toBe(byId('two'));
  });

  it('focuses an item by its index or itself, making it the active one, and refuses what the browser refuses', async () => {
    const { harness } = await mount(`${TABS}<button role="tab" id="hidden" style="visibility: hidden">4</button>`, 'vertical');

    expect(await harness.focusItem(0)).toBe(true);
    expect(activeElement()).toBe(byId('one'));
    expect(harness.active()).toBe(byId('one'));

    expect(await harness.focusItem(byId('three'))).toBe(true);
    expect(harness.active()).toBe(byId('three'));
    expect(await harness.focusItem(byId('hidden'))).toBe(false);
    expect(activeElement()).toBe(byId('three'));

    await harness.press('arrowdown');
    expect(activeElement()).toBe(byId('one'));
    await expect(harness.focusItem(3)).rejects.toThrow(new RangeError('rovingFocusHarness: no item at index 3, the group holding 3'));
  });

  it('presses keys on the container when the group holds no item', async () => {
    const { fixture, harness } = await mount('<p>nothing</p>');
    const outside = focusOutside();
    const keydown = vi.fn();
    fixture.element.addEventListener('keydown', keydown);

    const event = await harness.press('arrowright');

    expect(harness.active()).toBeNull();
    expect(keydown).toHaveBeenCalledWith(event);
    expect(event.target).toBe(fixture.element);
    expect(event.defaultPrevented).toBe(false);
    expect(activeElement()).toBe(outside);
  });
});
