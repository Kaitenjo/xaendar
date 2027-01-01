// @vitest-environment happy-dom
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { RovingFocusOptions } from '../../types/roving-focus-options.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { ROW_LISTS } = await import('../../utils/row-list/row-list.utils');
const { ROVING_FOCUS_ITEMS, RovingFocus } = await import('./roving-focus.model');
type RovingFocus = InstanceType<typeof RovingFocus>;

const OPTIONS: RovingFocusOptions = { items: ROVING_FOCUS_ITEMS, orientation: 'vertical', wrap: true };

/**
 * Creates a container in the body holding the HTML given, with the attributes given, and the roving tabindex of it.
 */
function create(html: string, options: Partial<RovingFocusOptions> = {}, attributes: Record<string, string> = {}) {
  const container = document.body.appendChild(document.createElement('div'));
  Object.entries(attributes).forEach(([name, value]) => container.setAttribute(name, value));
  container.innerHTML = html;
  const roving = new RovingFocus(container, { ...OPTIONS, ...options });
  return { container, roving };
}

/**
 * Gives the tabindex of the elements of a container matching a selector.
 */
const tabIndexes = (container: HTMLElement, selector = '[role]') => [...container.querySelectorAll<HTMLElement>(selector)].map(element => element.tabIndex);

/**
 * Dispatches a keydown on an element, giving the event to the roving tabindex as the directive does.
 */
function press(roving: RovingFocus, target: HTMLElement, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  Object.defineProperty(event, 'target', { value: target });
  roving.handleEvent(event);
  return event;
}

/**
 * Lets the mutation observers run.
 */
const flush = () => new Promise<void>(resolve => setTimeout(resolve));

const THREE = '<button role="tab" id="a">a</button><button role="tab" id="b">b</button><button role="tab" id="c">c</button>';

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe('RovingFocus', () => {
  it('makes the first item the only one the Tab key reaches', () => {
    const { container, roving } = create(THREE);

    expect(tabIndexes(container)).toEqual([0, -1, -1]);
    expect(roving.active?.id).toBe('a');
  });

  it('starts while the focus is in another component', () => {
    const { container, roving } = create(THREE);
    document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' }).append(container);
    const other = document.body.appendChild(document.createElement('div'));
    other.attachShadow({ mode: 'open' }).appendChild(document.createElement('input')).focus();

    roving.sync();
    expect(tabIndexes(container)).toEqual([0, -1, -1]);
    expect(document.activeElement).toBe(other);
  });

  it('writes the attribute tabindex on every item, the ones the browser does not focus by their nature included', () => {
    const { container } = create('<li role="option"></li><li role="option"></li><div role="option" tabindex="-1"></div>');

    expect([...container.children].map(item => item.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
  });

  it('leaves out the items of a group it holds, which its own group manages, and takes them back once it stops', () => {
    const { container, roving } = create('<i role="menuitem" id="a"></i><div role="menu" id="menu"><i role="menuitem" id="b"></i><i role="menuitem" id="c"></i></div><i role="menuitem" id="d"></i>');
    const inner = new RovingFocus(container.querySelector<HTMLElement>('#menu')!, OPTIONS);
    const item = (id: string) => container.querySelector<HTMLElement>(`#${id}`)!;

    expect(roving.items().map(found => found.id)).toEqual(['a', 'd']);
    expect(inner.items().map(found => found.id)).toEqual(['b', 'c']);
    expect(['a', 'b', 'c', 'd'].map(id => item(id).getAttribute('tabindex'))).toEqual(['0', '0', '-1', '-1']);
    const event = press(roving, item('b'), 'ArrowDown');
    expect(event.defaultPrevented).toBe(false);
    expect(roving.active?.id).toBe('a');

    inner.destroy();
    expect(roving.items().map(found => found.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(['a', 'b', 'c', 'd'].map(id => item(id).getAttribute('tabindex'))).toEqual(['0', '-1', '-1', '-1']);
  });

  it('gives an element that is no longer an item the tabindex it had: with another selector, out of the container, or once it stops', async () => {
    const { roving } = create('<button id="a">a</button><button id="b" tabindex="3">b</button><i role="tab" id="c"></i><i role="tab" id="d"></i><button id="e">e</button>', { items: 'button' });
    const item = (id: string) => document.querySelector<HTMLElement>(`#${id}`)!;
    const written = () => ['a', 'b', 'c', 'd', 'e'].map(id => item(id).getAttribute('tabindex'));
    expect(written()).toEqual(['0', '-1', null, null, '-1']);

    document.body.append(item('e'));
    await flush();
    expect(written()).toEqual(['0', '-1', null, null, null]);

    roving.setOptions({ ...OPTIONS, items: '[role="tab"]' });
    expect(written()).toEqual([null, '3', '0', '-1', null]);

    roving.destroy();
    roving.destroy();
    expect(written()).toEqual([null, '3', null, null, null]);
  });

  it('lets a group starting inside it read the tabindex its items had, whichever group stops first', () => {
    const html = '<button role="menuitem" id="a">a</button><div id="menu"><button role="menuitem" id="b">b</button><button role="menuitem" id="c" tabindex="5">c</button></div>';
    const written = (container: HTMLElement) => ['a', 'b', 'c'].map(id => container.querySelector(`#${id}`)!.getAttribute('tabindex'));
    const first = create(html);
    const inner = new RovingFocus(first.container.querySelector<HTMLElement>('#menu')!, OPTIONS);
    expect(written(first.container)).toEqual(['0', '0', '-1']);

    inner.destroy();
    expect(written(first.container)).toEqual(['0', '-1', '-1']);
    first.roving.destroy();
    expect(written(first.container)).toEqual([null, null, '5']);

    const second = create(html);
    const nested = new RovingFocus(second.container.querySelector<HTMLElement>('#menu')!, OPTIONS);
    second.roving.destroy();
    expect(written(second.container)).toEqual([null, '0', '-1']);
    nested.destroy();
    expect(written(second.container)).toEqual([null, null, '5']);
  });

  it('finds its items in a form with a field named like the parent of an element', () => {
    const { container, roving } = create('<form><i role="menuitem">a</i></form>');
    const form = container.querySelector('form')!;
    // The one of happy-dom walks up through the property of the form
    const shown = vi.spyOn(Element.prototype, 'checkVisibility').mockReturnValue(true);
    onTestFinished(() => shown.mockRestore());
    Object.defineProperty(form, 'parentElement', { configurable: true, value: form.appendChild(document.createElement('input')) });
    const item = form.appendChild(document.createElement('i'));
    item.setAttribute('role', 'menuitem');

    roving.sync();

    expect(item.getAttribute('tabindex')).toBe('-1');
    roving.destroy();
  });

  it('starts nothing with a selector that is not valid, and keeps its items when given one later', async () => {
    const { container, roving } = create('<div id="menu"><i role="menuitem" id="a"></i></div><i role="menuitem" id="b"></i>');
    const observe = vi.spyOn(MutationObserver.prototype, 'observe');

    expect(() => new RovingFocus(container.querySelector<HTMLElement>('#menu')!, { ...OPTIONS, items: '[' })).toThrow();
    expect(() => new RovingFocus(container.querySelector<HTMLElement>('#menu')!, { ...OPTIONS, items: '' })).toThrow();
    expect(observe).not.toHaveBeenCalled();
    expect(roving.items().map(item => item.id)).toEqual(['a', 'b']);

    expect(() => roving.setOptions({ ...OPTIONS, items: '[' })).toThrow();
    container.insertAdjacentHTML('beforeend', '<i role="menuitem" id="c"></i>');
    await flush();
    expect(roving.items().map(item => item.id)).toEqual(['a', 'b', 'c']);
    expect(container.querySelector('#c')!.getAttribute('tabindex')).toBe('-1');
    observe.mockRestore();
  });

  it('makes another item active when a group starting inside it holds its active one', () => {
    const { container, roving } = create('<div id="menu"><i role="menuitem" id="a"></i></div><i role="menuitem" id="b"></i>');
    expect(roving.active?.id).toBe('a');

    new RovingFocus(container.querySelector<HTMLElement>('#menu')!, OPTIONS);

    expect(roving.active?.id).toBe('b');
    expect(container.querySelector('#b')!.getAttribute('tabindex')).toBe('0');
  });

  it('makes the selected, checked or current item active at first', () => {
    expect(create('<i role="option"></i><i role="option" aria-selected="true" id="s"></i>').roving.active?.id).toBe('s');
    expect(create('<i role="radio" aria-checked="false"></i><i role="radio" aria-checked="true" id="c"></i>').roving.active?.id).toBe('c');
    expect(create('<i role="tab" aria-current="false"></i><i role="tab" aria-current=""></i><i role="tab" aria-current="page" id="p"></i>').roving.active?.id).toBe('p');
  });

  it('leaves out the disabled, hidden and inert items', () => {
    const { container, roving } = create('<button role="tab" disabled>a</button><i role="tab" aria-disabled="true"></i><div hidden><i role="tab"></i></div><i role="tab" inert></i><i role="tab" id="e"></i>');

    expect(roving.items().map(item => item.id)).toEqual(['e']);
    expect(container.querySelector<HTMLElement>('#e')!.tabIndex).toBe(0);
  });

  it('leaves out a component whose input disabled is true, and keeps it when false', () => {
    const { roving } = create('<x-tab role="tab" id="a"></x-tab><x-tab role="tab" id="b"></x-tab>');
    Object.defineProperty(document.querySelector('#a'), 'disabled', { value: () => true });
    Object.defineProperty(document.querySelector('#b'), 'disabled', { value: () => false });

    expect(roving.items().map(item => item.id)).toEqual(['b']);
  });

  it('leaves out the items not rendered or with visibility: hidden, which the arrows skip', () => {
    const { container, roving } = create('<i role="tab" id="a" style="visibility: hidden"></i><div style="display: none"><i role="tab" id="b"></i></div><i role="tab" id="c"></i><i role="tab" id="d"></i>');

    expect(roving.items().map(item => item.id)).toEqual(['c', 'd']);
    expect(roving.active?.id).toBe('c');
    container.querySelector<HTMLElement>('#d')!.style.visibility = 'hidden';
    press(roving, container.querySelector<HTMLElement>('#c')!, 'ArrowDown');
    expect(roving.active?.id).toBe('c');
  });

  it('leaves out the items assigned to a slot not rendered, or to none, which happy-dom tells shown past the slot', () => {
    const container = document.body.appendChild(document.createElement('div'));
    container.attachShadow({ mode: 'open' }).innerHTML = '<slot></slot><div style="display: none"><slot name="boxed"></slot></div>';
    container.innerHTML = '<i role="tab" id="a"></i><i role="tab" id="b" slot="boxed"></i><i role="tab" id="c" slot="none"></i><x-box><i role="tab" id="d"></i></x-box><x-box><i role="tab" id="e"></i></x-box>';
    const [shown, hidden] = Array.from(container.querySelectorAll('x-box'));
    shown.attachShadow({ mode: 'open' }).innerHTML = '<slot></slot>';
    hidden.attachShadow({ mode: 'open' }).innerHTML = '<slot hidden></slot>';
    const roving = new RovingFocus(container, OPTIONS);

    expect(roving.items().map(item => item.id)).toEqual(['a', 'd']);
    press(roving, container.querySelector<HTMLElement>('#a')!, 'ArrowDown');
    expect(roving.active?.id).toBe('d');
    press(roving, container.querySelector<HTMLElement>('#d')!, 'ArrowDown');
    expect(roving.active?.id).toBe('a');
  });

  it('has no items in a container that is hidden or inert', () => {
    const { container, roving } = create(THREE);

    container.setAttribute('inert', '');
    expect(roving.items()).toEqual([]);
  });

  it('leaves a single Tab stop, taking an aria-disabled item out of the Tab order, also once the active item becomes one', async () => {
    const { container, roving } = create('<button role="tab" id="a">a</button><button role="tab" id="b" aria-disabled="true">b</button><button role="tab" id="c">c</button>');
    const stops = () => [...container.querySelectorAll<HTMLElement>('button')].filter(button => button.tabIndex >= 0).map(button => button.id);
    expect(stops()).toEqual(['a']);

    container.querySelector('#a')!.setAttribute('aria-disabled', 'true');
    await flush();
    expect(roving.active?.id).toBe('c');
    expect(stops()).toEqual(['c']);

    container.querySelector<HTMLElement>('#c')!.focus();
    roving.handleEvent(Object.defineProperty(new FocusEvent('focusin'), 'target', { value: container.querySelector('#c') }));
    expect(stops()).toEqual(['c']);
  });

  it('has no active item without items', () => {
    expect(create('<p></p>').roving.active).toBeNull();
  });

  it.each([
    ['not rendered, as a closed popover', 'style', 'display: none'],
    ['with visibility: hidden', 'style', 'visibility: hidden'],
    ['hidden', 'hidden', ''],
    ['inert', 'inert', '']
  ])('keeps in a group %s the stop the Tab key reaches once it is shown: its active item, at first the selected one, else the first one enabled', async (_description, name, value) => {
    const { container, roving } = create('<button role="tab" id="a" disabled>a</button><button role="tab" id="b">b</button><button role="tab" id="c">c</button>', {}, { [name]: value });
    expect(roving.items()).toEqual([]);
    expect(tabIndexes(container)).toEqual([-1, 0, -1]);
    expect(create('<i role="tab"></i><i role="tab" aria-selected="true" id="s"></i>', {}, { [name]: value }).roving.active?.id).toBe('s');

    container.removeAttribute(name);
    roving.handleEvent(Object.defineProperty(new FocusEvent('focusin'), 'target', { value: container.querySelector('#c') }));
    container.setAttribute(name, value);
    container.insertAdjacentHTML('afterbegin', '<button role="tab" id="d">d</button>');
    await flush();
    expect(tabIndexes(container)).toEqual([-1, -1, -1, 0]);
  });

  it('makes another item active when a class or a style hides its active one', async () => {
    const { container } = create(`<style>.off { display: none }</style>${THREE}`);

    container.querySelector('#a')!.className = 'off';
    await flush();
    expect(tabIndexes(container)).toEqual([-1, 0, -1]);

    container.querySelector<HTMLElement>('#b')!.style.visibility = 'hidden';
    await flush();
    expect(tabIndexes(container)).toEqual([-1, -1, 0]);
  });

  it('makes another item active when the size of the container changes, as with its active one hidden by a media query, until it stops', () => {
    let resize = () => {};
    const observe = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal('ResizeObserver', class {
      public readonly observe = observe;
      public readonly disconnect = disconnect;

      constructor(callback: () => void) {
        resize = callback;
      }
    });
    const { container, roving } = create(THREE);
    expect(observe).toHaveBeenCalledExactlyOnceWith(container);

    document.body.insertAdjacentHTML('beforeend', '<style>#a { display: none }</style>');
    resize();
    expect(tabIndexes(container)).toEqual([-1, 0, -1]);

    roving.destroy();
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('has no active item while each one is disabled', () => {
    expect(create('<button role="tab" disabled></button><i role="tab" aria-disabled="true"></i>', {}, { style: 'display: none' }).roving.active).toBeNull();
  });

  it('moves the focus with the arrow keys of its orientation, Home and End, preventing only them', () => {
    const { container, roving } = create(THREE);
    const [first, second, third] = container.children as unknown as HTMLElement[];
    first.focus();

    expect(press(roving, first, 'ArrowDown').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(second);
    expect(tabIndexes(container)).toEqual([-1, 0, -1]);

    press(roving, second, 'End');
    expect(document.activeElement).toBe(third);
    press(roving, third, 'Home');
    expect(document.activeElement).toBe(first);
    press(roving, first, 'ArrowUp');
    expect(document.activeElement).toBe(third);

    expect(press(roving, third, 'ArrowRight').defaultPrevented).toBe(false);
    expect(press(roving, third, 'ArrowLeft').defaultPrevented).toBe(false);
    expect(press(roving, third, 'a').defaultPrevented).toBe(false);
    expect(press(roving, third, 'ArrowDown', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(press(roving, third, 'ArrowDown', { altKey: true }).defaultPrevented).toBe(false);
    expect(press(roving, third, 'ArrowDown', { metaKey: true }).defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(third);
  });

  it('moves left and right horizontally, swapped in a right-to-left text, and with every arrow for both', () => {
    const { container, roving } = create(THREE, { orientation: 'horizontal' });
    const [first, second] = container.children as unknown as HTMLElement[];

    expect(press(roving, first, 'ArrowDown').defaultPrevented).toBe(false);
    expect(press(roving, first, 'ArrowUp').defaultPrevented).toBe(false);
    press(roving, first, 'ArrowRight');
    expect(document.activeElement).toBe(second);
    press(roving, second, 'ArrowLeft');
    expect(document.activeElement).toBe(first);

    container.style.direction = 'rtl';
    press(roving, first, 'ArrowLeft');
    expect(document.activeElement).toBe(second);

    container.style.direction = '';
    roving.setOptions({ ...OPTIONS, orientation: 'both' });
    press(roving, second, 'ArrowDown');
    press(roving, container.children[2] as HTMLElement, 'ArrowLeft');
    expect(document.activeElement).toBe(second);
  });

  it('stops at the ends without wrap', () => {
    const { container, roving } = create(THREE, { wrap: false });
    const [first, , third] = container.children as unknown as HTMLElement[];

    press(roving, first, 'ArrowUp');
    expect(document.activeElement).toBe(first);
    press(roving, third, 'ArrowDown');
    expect(document.activeElement).toBe(third);
  });

  it('moves from the place of an item disabled while it holds the focus, which keeps it', async () => {
    const { container, roving } = create('<button role="tab" id="a">a</button><button role="tab" id="b">b</button><button role="tab" id="c">c</button><button role="tab" id="d">d</button>');
    const item = (id: string) => container.querySelector<HTMLElement>(`#${id}`)!;
    item('b').focus();
    item('b').setAttribute('aria-disabled', 'true');
    await flush();

    expect(press(roving, item('b'), 'ArrowDown').defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('c');
    press(roving, item('b'), 'ArrowUp');
    expect(document.activeElement?.id).toBe('a');
    press(roving, item('b'), 'End');
    expect(document.activeElement?.id).toBe('d');
    press(roving, item('b'), 'Home');
    expect(document.activeElement?.id).toBe('a');
    expect(roving.active?.id).toBe('a');

    item('a').setAttribute('aria-disabled', 'true');
    item('d').setAttribute('aria-disabled', 'true');
    press(roving, item('a'), 'ArrowUp');
    expect(document.activeElement?.id).toBe('c');
    press(roving, item('d'), 'ArrowDown');
    expect(document.activeElement?.id).toBe('c');
    roving.setOptions({ ...OPTIONS, wrap: false });
    press(roving, item('a'), 'ArrowUp');
    expect(document.activeElement?.id).toBe('c');
    press(roving, item('d'), 'ArrowDown');
    expect(document.activeElement?.id).toBe('c');
    press(roving, item('a'), 'ArrowDown');
    expect(document.activeElement?.id).toBe('c');

    item('c').setAttribute('aria-disabled', 'true');
    expect(press(roving, item('c'), 'ArrowDown').defaultPrevented).toBe(false);
  });

  describe('with a text field among the items', () => {
    const BAR = (field: string) => `<button id="first"></button>${field}<button id="last"></button>`;

    /**
     * Presses a key on an element through the DOM, the group hearing it on its container as the directive does, and tells
     * the id of the element of the document focused then.
     */
    function type(roving: RovingFocus, container: HTMLElement, target: HTMLElement, key: string, init: KeyboardEventInit = {}): string | undefined {
      const listener = (event: Event) => {
        // Out of a shadow root the target is its host, which happy-dom does not apply
        Object.defineProperty(event, 'target', { value: (target.getRootNode() as Partial<ShadowRoot>).host ?? target });
        roving.handleEvent(event);
      };
      container.addEventListener('keydown', listener);
      target.focus();
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, composed: true, ...init }));
      container.removeEventListener('keydown', listener);
      return document.activeElement?.id;
    }

    /**
     * Creates a toolbar with a field between two buttons, and gives what a key pressed with the caret, or the selection,
     * at a place of its text focuses.
     */
    function bar(field: string, options: Partial<RovingFocusOptions> = {}) {
      const { container, roving } = create(BAR(field), { items: 'button, input, textarea', orientation: 'horizontal', ...options });
      const element = container.querySelector<HTMLInputElement>('#field')!;
      return (key: string, start?: number, end = start, init?: KeyboardEventInit) => {
        element.focus();
        start !== undefined && element.setSelectionRange(start, end!);
        return type(roving, container, element, key, init);
      };
    }

    it('leaves the arrows, Home and End to the field until the caret is at the end they go to', () => {
      const from = bar('<input id="field" value="hello" />');

      expect(['ArrowRight', 'ArrowLeft', 'Home', 'End'].map(key => from(key, 2))).toEqual(['field', 'field', 'field', 'field']);
      expect(['ArrowRight', 'End'].map(key => from(key, 5))).toEqual(['last', 'last']);
      expect(['ArrowLeft', 'Home'].map(key => from(key, 0))).toEqual(['first', 'first']);
      expect(['ArrowRight', 'End'].map(key => from(key, 0))).toEqual(['field', 'field']);
    });

    it('leaves the field the keys changing its selection and the ones of the text being composed', () => {
      const from = bar('<input id="field" value="hello" />');

      expect(from('ArrowRight', 2, 5)).toBe('field');
      expect(from('ArrowLeft', 0, 5)).toBe('field');
      expect(from('ArrowRight', 5, 5, { shiftKey: true })).toBe('field');
      expect(from('ArrowRight', 5, 5, { isComposing: true })).toBe('field');
    });

    it('follows the direction of the text', () => {
      const from = bar('<input id="field" value="hello" style="direction: rtl" />');

      expect(from('ArrowRight', 5)).toBe('field');
      expect(from('ArrowRight', 0)).toBe('last');
      expect(from('ArrowLeft', 5)).toBe('first');
    });

    it('takes up and down from a field of one line, not from a textarea with lines left', () => {
      expect(bar('<input id="field" value="hello" />', { orientation: 'vertical' })('ArrowDown', 2)).toBe('last');
      document.body.replaceChildren();

      const from = bar('<textarea id="field">one two</textarea>', { orientation: 'vertical' });
      expect([from('ArrowDown', 2), from('ArrowUp', 2)]).toEqual(['field', 'field']);
      expect([from('ArrowDown', 7), from('ArrowUp', 0)]).toEqual(['last', 'first']);
    });

    it('takes the arrows from a field telling no caret, Home and End too unless they are its own', () => {
      const from = bar('<input id="field" type="number" value="12" />');
      expect(['ArrowRight', 'ArrowLeft', 'Home', 'End'].map(key => from(key))).toEqual(['last', 'first', 'field', 'field']);
      document.body.replaceChildren();

      expect(['ArrowRight', 'Home'].map(key => bar('<input id="field" type="checkbox" />')(key))).toEqual(['last', 'first']);
    });

    it('leaves the keys to a field inside the shadow root of an item', () => {
      const { container, roving } = create(BAR('<x-field id="field"></x-field>'), { items: 'button, x-field', orientation: 'horizontal' });
      const root = container.querySelector('x-field')!.attachShadow({ mode: 'open' });
      root.innerHTML = '<input value="hello" />';
      const field = root.querySelector('input')!;

      field.setSelectionRange(2, 2);
      expect(type(roving, container, field, 'ArrowRight')).toBe('field');
      field.setSelectionRange(5, 5);
      expect(type(roving, container, field, 'ArrowRight')).toBe('last');
    });

    it('leaves the keys to an editable element until no text is left where they go to', () => {
      const { container, roving } = create(BAR('<p id="field" contenteditable="true" tabindex="0">one <b>two</b></p>'), { items: 'button, p', orientation: 'horizontal' });
      const field = container.querySelector<HTMLElement>('#field')!;
      const [text, bold] = [field.firstChild!, field.querySelector('b')!.firstChild!];
      const from = (key: string, start: [Node, number], end = start, init?: KeyboardEventInit) => {
        getSelection()!.setBaseAndExtent(...start, ...end);
        return type(roving, container, field, key, init);
      };

      expect(['ArrowRight', 'ArrowLeft', 'Home', 'End'].map(key => from(key, [text, 4]))).toEqual(['field', 'field', 'field', 'field']);
      expect(['ArrowRight', 'End'].map(key => from(key, [bold, 3]))).toEqual(['last', 'last']);
      expect(['ArrowLeft', 'Home'].map(key => from(key, [text, 0]))).toEqual(['first', 'first']);
      expect(from('ArrowRight', [text, 0], [bold, 3])).toBe('field');
      expect(from('ArrowRight', [bold, 3], [bold, 3], { shiftKey: true })).toBe('field');
      expect(from('ArrowRight', [bold, 3], [bold, 3], { isComposing: true })).toBe('field');

      // The whitespace laying out the template is no text
      field.prepend('\n  ');
      field.append('\n');
      expect(from('ArrowRight', [bold, 3])).toBe('last');
      expect(from('ArrowLeft', [text, 0])).toBe('first');

      // The caret elsewhere, or not told by the browser: the arrow moves the focus
      expect(from('ArrowRight', [container, 0])).toBe('last');
      getSelection()!.removeAllRanges();
      expect(type(roving, container, field, 'ArrowRight')).toBe('last');
    });

    it('reads the caret of an editable element inside the shadow root of an item as each browser tells it', () => {
      const { container, roving } = create(BAR('<x-field id="field"></x-field>'), { items: 'button, x-field', orientation: 'horizontal' });
      const root = container.querySelector('x-field')!.attachShadow({ mode: 'open' });
      root.innerHTML = '<p contenteditable="true" tabindex="0">one</p>';
      const field = root.querySelector('p')!;
      const caret = document.createRange();
      const press = () => [1, 3].map(offset => {
        caret.setStart(field.firstChild!, offset);
        caret.collapse(true);
        return type(roving, container, field, 'ArrowRight');
      });

      // Safari, and its first versions, which take the roots themselves
      const selection = getSelection()!;
      selection.removeAllRanges();
      const getComposedRanges = vi.fn((_options: unknown) => [caret]);
      Object.assign(selection, { getComposedRanges });
      try {
        expect(press()).toEqual(['field', 'last']);
        expect(getComposedRanges).toHaveBeenLastCalledWith({ shadowRoots: [root] });
        getComposedRanges.mockImplementation(options => {
          if (options !== root) {
            throw new TypeError('Not a ShadowRoot');
          }

          return [caret];
        });
        expect(press()).toEqual(['field', 'last']);
      } finally {
        delete (selection as Partial<Selection>).getComposedRanges;
      }

      // Chromium
      Object.assign(root, { getSelection: () => ({ rangeCount: 1, getRangeAt: () => caret }) });
      expect(press()).toEqual(['field', 'last']);
    });

    it('leaves an item the keys it handles itself', () => {
      const { container, roving } = create(BAR('<i role="slider" id="slider" tabindex="0"></i>'), { items: 'button, [role=slider]', orientation: 'horizontal' });
      const slider = container.querySelector<HTMLElement>('#slider')!;
      slider.addEventListener('keydown', event => event.key === 'ArrowRight' && event.preventDefault());

      expect(type(roving, container, slider, 'ArrowRight')).toBe('slider');
      expect(type(roving, container, slider, 'ArrowLeft')).toBe('first');
    });
  });

  describe('with an item chosen', () => {
    const CHOICES = '<i role="radio" id="a" aria-checked="true"></i><i role="radio" id="b" aria-checked="false"></i><i role="radio" id="c" aria-checked="false"></i>';
    const byId = (id: string) => document.getElementById(id)!;

    /**
     * Checks an item only, as a component does when its value changes, and lets the observers run.
     */
    async function check(id: string): Promise<void> {
      ['a', 'b', 'c'].forEach(item => byId(item).setAttribute('aria-checked', String(item === id)));
      await flush();
    }

    /**
     * Gives the group the event of the focus leaving an item.
     */
    function leave(roving: RovingFocus, id: string, relatedTarget: Element | null): void {
      const event = new FocusEvent('focusout', { bubbles: true, relatedTarget });
      byId(id).dispatchEvent(event);
      roving.handleEvent(event);
    }

    it.each(['aria-selected', 'aria-checked', 'aria-current'])('makes active the item chosen later with %s, the focus being elsewhere', async attribute => {
      const { container, roving } = create(THREE);
      byId('c').setAttribute(attribute, 'true');
      await flush();

      expect(roving.active?.id).toBe('c');
      expect(tabIndexes(container)).toEqual([-1, -1, 0]);

      byId('c').setAttribute(attribute, 'false');
      await flush();
      expect(roving.active?.id).toBe('c');
    });

    it('keeps active the item holding the focus while another one is chosen, then the chosen one once the focus leaves the group', async () => {
      const { container, roving } = create(CHOICES + '<input id="field" />');
      byId('a').focus();
      press(roving, byId('a'), 'ArrowDown');
      await check('c');
      expect(roving.active?.id).toBe('b');

      leave(roving, 'b', byId('field'));
      expect(roving.active?.id).toBe('b');

      leave(roving, 'b', null);
      expect(roving.active?.id).toBe('c');
      expect(tabIndexes(container)).toEqual([-1, -1, 0]);
    });

    it('keeps the last item focused when the focus leaves a group with none chosen, or with one that is not available', () => {
      const { roving } = create(THREE);
      press(roving, byId('a'), 'ArrowDown');
      leave(roving, 'b', document.body);
      expect(roving.active?.id).toBe('b');

      byId('c').setAttribute('aria-selected', 'true');
      byId('c').toggleAttribute('disabled', true);
      leave(roving, 'b', null);
      expect(roving.active?.id).toBe('b');
    });

    it('keeps the active item among several chosen ones', async () => {
      const { roving } = create(CHOICES);
      byId('c').setAttribute('aria-checked', 'true');
      press(roving, byId('a'), 'End');
      leave(roving, 'c', null);
      expect(roving.active?.id).toBe('c');
    });

    it('makes active the selected item rather than the current one, as the day chosen beside today in a calendar', async () => {
      const { roving } = create('<i role="gridcell" id="a" aria-current="date"></i><i role="gridcell" id="b"></i><i role="gridcell" id="c" aria-selected="true"></i>');
      expect(roving.active?.id).toBe('c');

      byId('c').setAttribute('aria-selected', 'false');
      await flush();
      expect(roving.active?.id).toBe('a');

      byId('b').setAttribute('aria-selected', 'true');
      await flush();
      expect(roving.active?.id).toBe('b');
    });

    it('follows the choice of a group not shown, whose items are all hidden', async () => {
      const { container, roving } = create(CHOICES);
      container.hidden = true;
      await check('b');
      expect(roving.active?.id).toBe('b');
    });

    it('follows the choice in a container out of the document', async () => {
      const { container, roving } = create(CHOICES);
      container.remove();
      container.children[1].setAttribute('aria-checked', 'true');
      container.children[0].removeAttribute('aria-checked');
      await flush();
      expect(roving.active?.id).toBe('b');
    });

    it('starts from the item holding the focus already, as when the element hydrates under the user, in a shadow root too', () => {
      const root = document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' });
      root.innerHTML = `<div>${CHOICES.replace('id="b"', 'id="b" tabindex="0"')}</div>`;
      root.querySelector<HTMLElement>('#b')!.focus();

      expect(new RovingFocus(root.querySelector('div')!, OPTIONS).active?.id).toBe('b');
    });
  });

  describe('among items in rows', () => {
    const rows = (...cells: string[]) => cells.map(row => `<div role="row">${row.split(' ').map(id => `<i role="gridcell" id="${id}"></i>`).join('')}</div>`).join('');
    const THREE_ROWS = rows('a0 b0 c0', 'a1 b1 c1', 'a2 b2 c2');

    /**
     * Presses a key on an element of the document, telling the id of the one focused then.
     */
    function moveFrom(roving: RovingFocus, id: string, key: string, init?: KeyboardEventInit): string | undefined {
      const target = document.getElementById(id)!;
      target.focus();
      expect(press(roving, target, key, init).defaultPrevented).toBe(true);
      return document.activeElement?.id;
    }

    it('moves among the cells, never on the rows holding them, as in a grid: along the row, then to the next one, and along the column', () => {
      const { container, roving } = create(THREE_ROWS, { orientation: 'both' });
      expect(roving.items()).toHaveLength(9);
      expect(container.querySelector('[role="row"]')!.hasAttribute('tabindex')).toBe(false);

      expect(moveFrom(roving, 'a0', 'ArrowRight')).toBe('b0');
      expect(moveFrom(roving, 'c0', 'ArrowRight')).toBe('a1');
      expect(moveFrom(roving, 'a1', 'ArrowLeft')).toBe('c0');
      expect(moveFrom(roving, 'c2', 'ArrowRight')).toBe('a0');
      expect(moveFrom(roving, 'b0', 'ArrowDown')).toBe('b1');
      expect(moveFrom(roving, 'b1', 'ArrowUp')).toBe('b0');
      expect(moveFrom(roving, 'b2', 'ArrowDown')).toBe('c0');
      expect(moveFrom(roving, 'c0', 'ArrowUp')).toBe('b2');
      expect(moveFrom(roving, 'a0', 'ArrowUp')).toBe('c2');
    });

    it('goes to the ends of the row with Home and End, and with Control to the ones of the grid', () => {
      const { roving } = create(THREE_ROWS, { orientation: 'both' });

      expect(moveFrom(roving, 'b1', 'Home')).toBe('a1');
      expect(moveFrom(roving, 'b1', 'End')).toBe('c1');
      expect(moveFrom(roving, 'b1', 'Home', { ctrlKey: true })).toBe('a0');
      expect(moveFrom(roving, 'b1', 'End', { ctrlKey: true })).toBe('c2');
      expect(press(roving, document.getElementById('b1')!, 'ArrowDown', { ctrlKey: true }).defaultPrevented).toBe(false);
    });

    it('stays in the row and in the column without wrap', () => {
      const { roving } = create(THREE_ROWS, { orientation: 'both', wrap: false });

      expect(moveFrom(roving, 'b0', 'ArrowDown')).toBe('b1');
      expect(moveFrom(roving, 'b0', 'ArrowRight')).toBe('c0');
      expect(moveFrom(roving, 'c0', 'ArrowRight')).toBe('c0');
      expect(moveFrom(roving, 'a1', 'ArrowLeft')).toBe('a1');
      expect(moveFrom(roving, 'a2', 'ArrowDown')).toBe('a2');
      expect(moveFrom(roving, 'b0', 'ArrowUp')).toBe('b0');
    });

    it('follows the column with the orientation vertical too, then the next one, which no other arrow reaches', () => {
      const { roving } = create(THREE_ROWS, { wrap: false });

      expect(moveFrom(roving, 'a0', 'ArrowDown')).toBe('a1');
      expect(moveFrom(roving, 'a2', 'ArrowDown')).toBe('b0');
      expect(moveFrom(roving, 'b1', 'Home')).toBe('a0');
      expect(moveFrom(roving, 'c2', 'ArrowDown')).toBe('c2');
    });

    it('counts the columns by the cells of the row, with their colspan, skipping the rows without an item available there', () => {
      const cell = (id: string) => `<td><p><button id="${id}">${id}</button></p></td>`;
      const { roving } = create(`<table><tr><td colspan="2"></td>${cell('wed')}</tr><tr>${cell('mon')}<td></td><td><button disabled></button></td></tr><tr><td></td>${cell('tue')}${cell('next')}</tr></table>`, { items: 'button', orientation: 'both' });

      expect(moveFrom(roving, 'wed', 'ArrowDown')).toBe('next');
      expect(moveFrom(roving, 'next', 'ArrowUp')).toBe('wed');
      expect(moveFrom(roving, 'mon', 'ArrowDown')).toBe('tue');
    });

    it('keeps the place in the cell among the items sharing it, the ones in no row apart', () => {
      const actions = (row: number) => `<tr><td>${row}</td><td><button id="edit${row}"></button><button id="delete${row}"></button></td></tr>`;
      const { roving } = create(`<button id="add"></button><table>${actions(0)}${actions(1)}</table>`, { items: 'button', orientation: 'both' });

      expect(moveFrom(roving, 'edit0', 'ArrowDown')).toBe('edit1');
      expect(moveFrom(roving, 'delete0', 'ArrowDown')).toBe('delete1');
      expect(moveFrom(roving, 'edit1', 'ArrowDown')).toBe('delete0');
      expect(moveFrom(roving, 'edit1', 'ArrowUp')).toBe('edit0');
      expect(moveFrom(roving, 'edit0', 'ArrowUp')).toBe('add');
      expect(moveFrom(roving, 'add', 'ArrowDown')).toBe('edit0');
    });

    it('moves among whole rows, given as the items, and among the items of a container inside a row, one after the other', () => {
      const { roving } = create(THREE_ROWS, { items: '[role="row"]', orientation: 'both' });
      const [first, second, third] = roving.items();
      press(roving, first, 'ArrowDown');
      expect(document.activeElement).toBe(second);
      press(roving, first, 'End');
      expect(document.activeElement).toBe(third);

      const outer = document.body.appendChild(document.createElement('table'));
      outer.innerHTML = `<tr><td><div>${THREE}</div></td></tr>`;
      const inner = new RovingFocus(outer.querySelector('div')!, { ...OPTIONS, orientation: 'both', wrap: false });
      expect(moveFrom(inner, 'a', 'ArrowDown')).toBe('b');
      expect(press(inner, document.getElementById('b')!, 'Home', { ctrlKey: true }).defaultPrevented).toBe(false);
    });
  });

  it('keeps the active item when a disabled one takes the focus, as the mouse gives it to an aria-disabled one', () => {
    const { container, roving } = create('<i role="tab" id="a"></i><i role="tab" id="b" aria-disabled="true"></i>');
    const event = new FocusEvent('focusin', { bubbles: true });
    container.querySelector('#b')!.dispatchEvent(event);
    roving.handleEvent(event);

    expect(roving.active?.id).toBe('a');
  });

  it('ignores the events of an element that is not an item', () => {
    const { container, roving } = create(`${THREE}<input id="field" />`);
    const field = container.querySelector<HTMLElement>('#field')!;

    expect(press(roving, field, 'ArrowDown').defaultPrevented).toBe(false);
    expect(roving.active?.id).toBe('a');
    const event = new FocusEvent('focusin');
    Object.defineProperty(event, 'target', { value: field });
    roving.handleEvent(event);
    expect(roving.active?.id).toBe('a');
  });

  it('makes active an item focused by the mouse or by code', () => {
    const { container, roving } = create(THREE);
    const event = new FocusEvent('focusin');
    Object.defineProperty(event, 'target', { value: container.children[2] });
    roving.handleEvent(event);

    expect(roving.active?.id).toBe('c');
    expect(tabIndexes(container)).toEqual([-1, -1, 0]);
  });

  it('follows the items entering and leaving, making another one active when the active one leaves or is disabled', async () => {
    const { container, roving } = create(THREE);
    container.insertAdjacentHTML('beforeend', '<button role="tab" id="d">d</button>');
    await flush();
    expect(tabIndexes(container)).toEqual([0, -1, -1, -1]);

    container.querySelector('#a')!.remove();
    await flush();
    expect(roving.active?.id).toBe('b');

    container.querySelector('#b')!.setAttribute('aria-disabled', 'true');
    await flush();
    expect(roving.active?.id).toBe('c');

    roving.destroy();
    container.querySelector('#c')!.remove();
    await flush();
    expect(roving.active?.id).toBe('c');
  });

  it.each([
    ['the group it enters syncs first', ['done', 'todo']],
    ['the group it leaves syncs first', ['todo', 'done']]
  ])('gives an element moved by code to another group the tabindex of that group, and back the one it had once the groups stop: %s', (_description, order) => {
    const groups = {
      todo: create('<li role="option" id="t1"></li><li role="option" id="t2"></li><button role="option" id="t3" tabindex="5"></button>'),
      done: create('<li role="option" id="d1"></li>')
    };
    const moved = [...groups.todo.container.querySelectorAll<HTMLElement>('#t2, #t3')];
    expect(moved.map(element => element.getAttribute('tabindex'))).toEqual(['-1', '-1']);

    // The observers of the two groups are notified in the order the groups started in: either one may sync first
    groups.done.container.append(...moved);
    order.forEach(name => groups[name as 'todo' | 'done'].roving.sync());
    expect(['t1', 'd1', 't2', 't3'].map(id => document.getElementById(id)!.getAttribute('tabindex'))).toEqual(['0', '0', '-1', '-1']);

    // The group it entered makes it active as any of its items
    document.getElementById('d1')!.remove();
    groups.done.roving.sync();
    expect(moved.map(element => element.getAttribute('tabindex'))).toEqual(['0', '-1']);

    groups.done.roving.destroy();
    groups.todo.roving.destroy();
    expect(moved.map(element => element.getAttribute('tabindex'))).toEqual([null, '5']);
    expect(document.getElementById('t1')!.hasAttribute('tabindex')).toBe(false);
  });

  it('reads the items with the selector of its options', () => {
    const { container, roving } = create('<li id="x"></li><li id="y"></li>', { items: 'li' });

    expect(roving.items().map(item => item.id)).toEqual(['x', 'y']);
    expect(tabIndexes(container, 'li')).toEqual([0, -1]);
  });

  describe('with a long list', () => {
    const ROWS = '<b role="gridcell" id="head"></b><section id="list"><p role="row"><i role="gridcell" id="a"></i><i role="gridcell" id="b"></i></p></section>';

    /**
     * Gives a list its place among the long ones, moving the focus by itself when `reaches` tells so.
     */
    function longList(element: Element, reaches = false) {
      const list = { keep: vi.fn(), reach: vi.fn(() => reaches), resume: vi.fn(), search: vi.fn(() => false) };
      ROW_LISTS.set(element, list);
      return list;
    }

    it.each([true, false])('asks the list, inside the container, for the row on the way: %s', reaches => {
      const { container, roving } = create(ROWS, { orientation: 'both' });
      const item = (id: string) => container.querySelector<HTMLElement>(`#${id}`)!;
      const list = longList(item('list'), reaches);
      item('a').focus();

      expect(press(roving, item('a'), 'ArrowRight').defaultPrevented).toBe(true);
      expect(list.reach).toHaveBeenLastCalledWith(roving, item('a'), item('b'), 1, false);
      expect(document.activeElement).toBe(item(reaches ? 'a' : 'b'));
      expect(list.keep.mock.calls).toEqual(reaches ? [] : [[item('b')]]);
      press(roving, item('head'), 'ArrowLeft');
      expect(list.reach).toHaveBeenLastCalledWith(roving, item('head'), item('b'), -1, false);
      press(roving, item('b'), 'End', { ctrlKey: true });
      expect(list.reach).toHaveBeenLastCalledWith(roving, undefined, item('b'), -1, false);
      press(roving, item('b'), 'ArrowUp');
      expect(list.reach).toHaveBeenLastCalledWith(roving, item('b'), expect.anything(), -1, true);
    });

    it('does not ask it for a key that stays in the row, nor for one an item handled', () => {
      const { container, roving } = create(ROWS, { orientation: 'both', wrap: false });
      const item = (id: string) => container.querySelector<HTMLElement>(`#${id}`)!;
      const list = longList(item('list'), true);

      press(roving, item('a'), 'End');
      expect(document.activeElement).toBe(item('b'));
      press(roving, item('b'), 'ArrowLeft');
      expect(document.activeElement).toBe(item('a'));
      const handled = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true });
      handled.preventDefault();
      Object.defineProperty(handled, 'target', { value: item('a') });
      roving.handleEvent(handled);
      expect(list.reach).not.toHaveBeenCalled();
    });

    it('enters the second of two lists from the first one', () => {
      const { container, roving } = create('<div id="one"><i role="option" id="a"></i></div><div id="two"><i role="option" id="b"></i></div>');
      const item = (id: string) => container.querySelector<HTMLElement>(`#${id}`)!;
      const [one, two] = [longList(item('one')), longList(item('two'), true)];

      press(roving, item('a'), 'ArrowDown');
      expect(one.reach).toHaveBeenCalledOnce();
      expect(two.reach).toHaveBeenCalledWith(roving, item('a'), item('b'), 1, false);
      expect(document.activeElement).not.toBe(item('b'));
    });

    it('gives the list, the container or one inside it, the keys pressed on it, not the ones of a group inside', () => {
      const { container, roving } = create('<div id="list"><i role="option"></i></div><div id="inner"><i role="option"></i><div id="deep"></div></div>');
      const element = (id: string) => container.querySelector<HTMLElement>(`#${id}`)!;
      const inner = new RovingFocus(element('inner'), OPTIONS);
      onTestFinished(() => inner.destroy());
      const lists = [container, element('list'), element('inner'), element('deep')].map(list => longList(list));

      for (const target of [container, element('list'), element('inner'), element('deep')]) {
        press(roving, target, 'ArrowDown');
      }

      expect(lists.map(({ resume }) => resume.mock.calls.length)).toEqual([1, 1, 0, 0]);
      const handled = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true });
      handled.preventDefault();
      Object.defineProperty(handled, 'target', { value: container });
      roving.handleEvent(handled);
      expect(lists[0].resume).toHaveBeenCalledOnce();
    });

    it('leaves the list outside alone from a group inside a row', () => {
      const { container } = create('<div role="option"><div id="toolbar"><button>a</button><button>b</button></div></div>');
      const outer = longList(container, true);
      const toolbar = container.querySelector<HTMLElement>('#toolbar')!;
      const inner = new RovingFocus(toolbar, { ...OPTIONS, items: 'button' });
      onTestFinished(() => inner.destroy());

      press(inner, toolbar.children[0] as HTMLElement, 'ArrowDown');
      expect(document.activeElement).toBe(toolbar.children[1]);
      expect(outer.reach).not.toHaveBeenCalled();
    });

    it('tells which way a key goes', () => {
      const { container, roving } = create(ROWS, { orientation: 'both' });
      const cell = container.querySelector<HTMLElement>('#a')!;
      const steps = (target = cell, init: KeyboardEventInit = {}) =>
        ['Home', 'End', 'ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'a'].map(key => roving.stepOf(new KeyboardEvent('keydown', { key, ...init }), target));

      expect(steps()).toEqual([1, -1, 1, -1, 1, -1, 0]);
      expect(steps(cell, { ctrlKey: true })).toEqual([1, -1, 0, 0, 0, 0, 0]);
      expect(steps(container.querySelector<HTMLElement>('#head')!, { ctrlKey: true })).toEqual([0, 0, 0, 0, 0, 0, 0]);
      expect(steps(cell, { altKey: true })).toEqual([0, 0, 0, 0, 0, 0, 0]);
      expect(steps(cell, { metaKey: true })).toEqual([0, 0, 0, 0, 0, 0, 0]);
      container.style.direction = 'rtl';
      expect(steps()).toEqual([1, -1, 1, -1, -1, 1, 0]);
      roving.setOptions({ ...OPTIONS, orientation: 'vertical' });
      expect(steps()).toEqual([1, -1, 1, -1, 0, 0, 0]);
      roving.setOptions({ ...OPTIONS, orientation: 'horizontal' });
      expect(steps()).toEqual([1, -1, 0, 0, -1, 1, 0]);
    });

    it('tells the column of a cell, the one of a row gone out of the page as well', () => {
      const { container, roving } = create(ROWS);
      const item = (id: string) => container.querySelector<HTMLElement>(`#${id}`)!;
      const [a, b, head] = [item('a'), item('b'), item('head')];
      const columns = [roving.columnOf(a), roving.columnOf(b)];

      a.parentElement!.remove();
      expect([roving.columnOf(a), roving.columnOf(b)]).toEqual(columns);
      expect(columns).toEqual([0, 1]);
      expect(roving.columnOf(head)).toBeUndefined();
      head.remove();
      expect(roving.columnOf(head)).toBeUndefined();
    });
  });
});
