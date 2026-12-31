// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FocusTrap } from './focus-trap.model';

/**
 * Creates a container in the body holding the HTML given, after a button opening it, and the trap of the container.
 */
function create(html: string) {
  const opener = document.body.appendChild(document.createElement('button'));
  opener.id = 'opener';
  const container = document.body.appendChild(document.createElement('div'));
  container.innerHTML = html;
  const trap = new FocusTrap(container);
  return { opener, container, trap };
}

/**
 * Gives the trap a Tab pressed while the element given holds the focus.
 */
function tab(trap: FocusTrap, focused: HTMLOrSVGElement, init: KeyboardEventInit = {}): KeyboardEvent {
  focused.focus();
  const event = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true, ...init });
  trap.handleEvent(event);
  return event;
}

/**
 * Gives the trap a focusin of the document reaching the element given.
 */
function focusIn(trap: FocusTrap, target: HTMLElement): void {
  const event = new FocusEvent('focusin', { bubbles: true, composed: true });
  target.addEventListener('focusin', () => trap.handleEvent(event), { once: true });
  target.dispatchEvent(event);
}

/**
 * Activates a trap, letting its first focus run.
 */
async function activate(trap: FocusTrap): Promise<void> {
  trap.update(true, true);
  await Promise.resolve();
}

const BUTTONS = '<button id="a">a</button><button id="b">b</button><button id="c">c</button>';

afterEach(() => {
  document.body.replaceChildren();
});

describe('FocusTrap', () => {
  it('focuses the first element when activated, and gives the focus back when deactivated', async () => {
    const { opener, container, trap } = create(BUTTONS);
    opener.focus();

    await activate(trap);
    expect(document.activeElement?.id).toBe('a');
    await activate(trap);
    expect(document.activeElement?.id).toBe('a');

    trap.update(false, true);
    expect(document.activeElement).toBe(opener);
    trap.update(false, true);
    expect(container.contains(document.activeElement)).toBe(false);
  });

  it('keeps the focus in a form whatever the names of its fields', async () => {
    const form = document.body.appendChild(document.createElement('form'));
    for (const name of ['hasAttribute', 'focus', 'firstElementChild', 'matches', 'isConnected']) {
      Object.defineProperty(form, name, { configurable: true, value: document.createElement('input') });
    }
    const trap = new FocusTrap(form);

    await activate(trap);
    expect(document.activeElement).toBe(form);
    trap.update(false, false);
  });

  it('focuses nothing when deactivated before its content rendered', async () => {
    const { opener, trap } = create(BUTTONS);
    opener.focus();
    trap.update(true, true);
    trap.update(false, false);
    await Promise.resolve();

    expect(document.activeElement).toBe(opener);
  });

  it('focuses the first element with autofocus first', async () => {
    const { trap } = create('<button id="a">a</button><input id="b" autofocus />');
    await activate(trap);

    expect(document.activeElement?.id).toBe('b');
  });

  it('focuses the first element with autofocus the browser can focus, one the Tab key does not reach too', async () => {
    const { trap } = create('<button id="a">a</button><h2 id="title" tabindex="-1" autofocus>t</h2><button id="b">b</button>');
    await activate(trap);
    expect(document.activeElement?.id).toBe('title');

    const plain = create('<p id="text" autofocus>p</p><button id="first">a</button><button id="off" autofocus disabled>b</button>');
    await activate(plain.trap);
    expect(document.activeElement?.id).toBe('first');
  });

  it('leaves the focus where it is when the container holds it already, in a shadow root or on an element the Tab key does not reach too', async () => {
    const { container, trap } = create('<button id="a">a</button><input id="b" autofocus /><h2 id="title" tabindex="-1">t</h2><button id="c">c</button><div></div>');
    container.querySelector<HTMLElement>('#c')!.focus();
    await activate(trap);
    expect(document.activeElement?.id).toBe('c');

    trap.update(false, false);
    container.querySelector<HTMLElement>('#title')!.focus();
    await activate(trap);
    expect(document.activeElement?.id).toBe('title');

    trap.update(false, false);
    const inner = container.lastElementChild!.attachShadow({ mode: 'open' });
    inner.innerHTML = '<button id="inner">i</button>';
    inner.querySelector<HTMLElement>('#inner')!.focus();
    await activate(trap);
    expect(inner.activeElement?.id).toBe('inner');
  });

  it('leaves the focus an element of the container took while its content rendered, giving it back to the element holding it before', async () => {
    const { opener, container, trap } = create(BUTTONS);
    opener.focus();
    trap.update(true, true);
    container.querySelector<HTMLElement>('#b')!.focus();
    await Promise.resolve();
    expect(document.activeElement?.id).toBe('b');

    trap.update(false, true);
    expect(document.activeElement).toBe(opener);
  });

  it('moves the focus the container itself holds to its first element', async () => {
    const { container, trap } = create(BUTTONS);
    container.setAttribute('tabindex', '-1');
    container.focus();
    await activate(trap);

    expect(document.activeElement?.id).toBe('a');
  });

  it('counts the links of SVG: the focus stays on one holding it, and Tab goes round them as round any element', async () => {
    const { opener, container, trap } = create('<button id="a">a</button><svg><a id="link" href="#x"></a><a id="last" href="#y"></a></svg>');
    const first = container.querySelector<HTMLElement>('#a')!;
    const link = container.querySelector<SVGElement>('#link')!;
    const last = container.querySelector<SVGElement>('#last')!;
    link.focus();
    await activate(trap);
    expect(document.activeElement).toBe(link);

    expect(tab(trap, link).defaultPrevented).toBe(false);
    expect(tab(trap, link, { shiftKey: true }).defaultPrevented).toBe(false);
    expect(tab(trap, last).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);
    expect(tab(trap, first, { shiftKey: true }).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);

    opener.focus();
    trap.update(false, true);
    expect(document.activeElement).toBe(link);
  });

  it('focuses the container when it holds no element the Tab key reaches, keeping its own tabindex', async () => {
    const { container, trap } = create('<p>text</p>');
    await activate(trap);
    expect(document.activeElement).toBe(container);
    expect(container.getAttribute('tabindex')).toBe('-1');

    const other = create('<p>text</p>');
    other.container.setAttribute('tabindex', '0');
    await activate(other.trap);
    expect(other.container.getAttribute('tabindex')).toBe('0');
  });

  it('does not give the focus back without restoreFocus, or to an element no longer in the document', async () => {
    const { opener, trap } = create(BUTTONS);
    opener.focus();
    await activate(trap);
    trap.update(false, false);
    expect(document.activeElement?.id).toBe('a');

    opener.focus();
    await activate(trap);
    opener.remove();
    trap.update(false, true);
    expect(document.activeElement?.id).toBe('a');
  });

  it('goes round the elements with Tab and Shift+Tab', async () => {
    const { container, trap } = create(BUTTONS);
    const [first, second, third] = container.children as unknown as HTMLElement[];
    await activate(trap);

    expect(tab(trap, third).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);
    expect(tab(trap, first, { shiftKey: true }).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(third);

    expect(tab(trap, second).defaultPrevented).toBe(false);
    expect(tab(trap, second, { shiftKey: true }).defaultPrevented).toBe(false);
    expect(tab(trap, container).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);
  });

  it('lets the browser move from a focused element the Tab key does not reach, going round only past the ends', async () => {
    const { container, trap } = create('<h2 id="start" tabindex="-1">s</h2><button id="a">a</button><h2 id="middle" tabindex="-1">m</h2><button id="b">b</button><p id="end" tabindex="-1">e</p>');
    const element = (id: string) => container.querySelector<HTMLElement>(`#${id}`)!;
    await activate(trap);

    expect(tab(trap, element('middle')).defaultPrevented).toBe(false);
    expect(tab(trap, element('middle'), { shiftKey: true }).defaultPrevented).toBe(false);
    expect(tab(trap, element('start')).defaultPrevented).toBe(false);
    expect(tab(trap, element('end'), { shiftKey: true }).defaultPrevented).toBe(false);
    expect(tab(trap, element('end')).defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('a');
    expect(tab(trap, element('start'), { shiftKey: true }).defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('b');
  });

  it('goes round from and to the radio of a group the Tab key reaches', async () => {
    const { container, trap } = create('<button id="a">a</button><input type="radio" name="r" id="r1" /><input type="radio" name="r" id="r2" checked /><input type="radio" name="r" id="r3" />');
    const element = (id: string) => container.querySelector<HTMLInputElement>(`#${id}`)!;
    await activate(trap);

    expect(tab(trap, element('r2')).defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('a');
    expect(tab(trap, element('r2'), { shiftKey: true }).defaultPrevented).toBe(false);
    expect(tab(trap, element('a'), { shiftKey: true }).defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('r2');

    element('r2').checked = false;
    expect(tab(trap, element('a'), { shiftKey: true }).defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('r3');
    expect(tab(trap, element('r1')).defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('a');
  });

  it('leaves Tab to the browser in a player and in a date, which have stops of their own, going round from a stop put beside the one at an end', async () => {
    const { container, trap } = create('<input type="date" id="date" /><button id="a">a</button><video controls id="video" slot="media"></video>');
    const element = (id: string) => container.querySelector<HTMLElement>(`#${id}`)!;
    // Only the browser dispatches a trusted key
    const press = async (id: string, shiftKey: boolean) => {
      await new Promise(resolve => setTimeout(resolve, 5));
      element(id).focus();
      const event = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true, shiftKey });
      Object.defineProperty(event, 'isTrusted', { value: true });
      trap.handleEvent(event);
      return event;
    };
    await activate(trap);

    expect((await press('video', false)).defaultPrevented).toBe(false);
    const after = element('video').nextElementSibling as HTMLElement;
    expect([after.tabIndex, after.slot]).toEqual([0, 'media']);
    after.focus();
    expect(document.activeElement?.id).toBe('date');

    expect((await press('date', true)).defaultPrevented).toBe(false);
    (element('date').previousElementSibling as HTMLElement).focus();
    expect(document.activeElement?.id).toBe('video');

    // The browser goes on to the button by itself
    expect((await press('date', false)).defaultPrevented).toBe(false);
    expect((await press('video', true)).defaultPrevented).toBe(false);
    await new Promise(resolve => setTimeout(resolve, 5));
    expect(Array.from(container.children, ({ id }) => id)).toEqual(['date', 'a', 'video']);
  });

  describe('with a frame at an end', () => {
    /**
     * Has the window lose the focus, or get it back, then lets the traps read which element holds it.
     */
    const tellWindow = async (type: 'blur' | 'focus') => {
      window.dispatchEvent(new FocusEvent(type));
      await new Promise(resolve => setTimeout(resolve, 5));
    };
    const ids = (container: Element) => Array.from(container.children, ({ id }) => id);

    it('puts a stop beside each frame at an end while a frame holds the focus, going round from it', async () => {
      const { container, trap } = create('<embed id="first" /><button id="b">b</button><embed id="middle" /><embed id="last" slot="media" />');
      const element = (id: string) => container.querySelector<HTMLElement>(`#${id}`)!;
      await activate(trap);

      element('middle').focus();
      await tellWindow('blur');
      expect(ids(container)).toEqual(['', 'first', 'b', 'middle', 'last', '']);
      const [before, after] = [container.firstElementChild as HTMLElement, container.lastElementChild as HTMLElement];
      expect([before.tabIndex, after.tabIndex, after.slot]).toEqual([0, 0, 'media']);

      after.focus();
      expect(document.activeElement?.id).toBe('first');
      before.focus();
      expect(document.activeElement?.id).toBe('last');

      element('b').focus();
      await tellWindow('focus');
      expect(ids(container)).toEqual(['first', 'b', 'middle', 'last']);
      trap.update(false, false);
    });

    it('goes from a stop to what was rendered past the frame since it holds the focus', async () => {
      const { container, trap } = create('<button id="a">a</button><embed id="frame" />');
      await activate(trap);
      container.querySelector('embed')!.focus();
      await tellWindow('blur');
      const stop = container.lastElementChild as HTMLElement;

      stop.insertAdjacentHTML('afterend', '<button id="disabled" disabled>d</button><button id="late">l</button>');
      stop.focus();
      expect(document.activeElement?.id).toBe('late');
      trap.update(false, false);
    });

    it('puts none beside an element the trap hears, nor while no frame of the container holds the focus', async () => {
      const { container, trap } = create('<button id="a">a</button><embed id="frame" />');
      const other = document.body.appendChild(document.createElement('embed'));
      await activate(trap);

      await tellWindow('blur');
      expect(ids(container)).toEqual(['a', 'frame']);
      other.focus();
      await tellWindow('blur');
      expect(ids(container)).toEqual(['a', 'frame']);
      container.querySelector('embed')!.focus();
      await tellWindow('blur');
      expect(ids(container)).toEqual(['a', 'frame', '']);
      trap.update(false, false);
    });

    it('puts them as it is activated, when a frame of the container holds the focus already', async () => {
      const { container, trap } = create('<button id="a">a</button><embed id="frame" />');
      container.querySelector('embed')!.focus();

      await activate(trap);
      expect(ids(container)).toEqual(['a', 'frame', '']);
      trap.update(false, false);
    });

    it('removes them once deactivated, following the window no more, or under a trap activated after it', async () => {
      const { container, trap } = create('<embed id="frame" />');
      const inner = create('<button id="b">b</button>');
      const frame = container.querySelector('embed')!;
      await activate(trap);
      expect(ids(container)).toEqual(['', 'frame', '']);

      await activate(inner.trap);
      frame.focus();
      await tellWindow('blur');
      expect(ids(container)).toEqual(['frame']);

      inner.trap.update(false, false);
      await tellWindow('blur');
      expect(ids(container)).toEqual(['', 'frame', '']);
      window.dispatchEvent(new FocusEvent('blur'));
      trap.update(false, false);
      expect(ids(container)).toEqual(['frame']);
      const handled = vi.spyOn(trap, 'handleEvent');
      await tellWindow('blur');
      await tellWindow('focus');
      expect(ids(container)).toEqual(['frame']);
      expect(handled).not.toHaveBeenCalled();
    });
  });

  it('moves the focus itself to a text that scrolls at an end, going round when it does not take it, as in Safari', async () => {
    const { container, trap } = create('<button id="a">a</button><button id="b">b</button><div id="text" style="overflow-y: auto">t</div>');
    const [, second, text] = container.children as unknown as HTMLElement[];
    Object.defineProperty(text, 'scrollHeight', { value: 100 });
    await activate(trap);

    expect(tab(trap, second).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(text);

    vi.spyOn(text, 'focus').mockImplementation(() => undefined);
    expect(tab(trap, second).defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('a');
  });

  it('takes a player and a date for one stop with the key of a script, which goes through none of their parts', async () => {
    const { container, trap } = create('<input type="date" id="date" /><video controls id="video"></video>');
    const [date, video] = container.children as unknown as HTMLElement[];
    await activate(trap);

    expect(tab(trap, video).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(date);
    expect(tab(trap, date, { shiftKey: true }).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(video);
  });

  it('goes on to the next element from one that does not take the focus, as a text that scrolls in Safari', async () => {
    const { container, trap } = create(BUTTONS);
    const [first, second, third] = container.children as unknown as HTMLElement[];
    await activate(trap);
    vi.spyOn(third, 'focus').mockImplementation(() => undefined);

    expect(tab(trap, first, { shiftKey: true }).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(second);
  });

  it('ignores the other keys, Tab with a modifier, and keys while inactive', async () => {
    const { container, trap } = create(BUTTONS);
    const third = container.lastElementChild as HTMLElement;

    expect(tab(trap, third).defaultPrevented).toBe(false);
    await activate(trap);
    expect(tab(trap, third, { key: 'Enter' }).defaultPrevented).toBe(false);
    expect(tab(trap, third, { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(tab(trap, third, { altKey: true }).defaultPrevented).toBe(false);
    expect(tab(trap, third, { metaKey: true }).defaultPrevented).toBe(false);
  });

  it('keeps Tab on the container when it holds no element the Tab key reaches', async () => {
    const { container, trap } = create('<p>text</p>');
    await activate(trap);

    expect(tab(trap, container).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(container);
  });

  it('goes into the shadow roots of the components inside it', async () => {
    const { container, trap } = create('<x-button></x-button><button id="last">l</button>');
    const inner = container.firstElementChild!.attachShadow({ mode: 'open' });
    inner.innerHTML = '<button id="inner">i</button>';
    await activate(trap);
    expect(inner.activeElement?.id).toBe('inner');

    tab(trap, container.lastElementChild as HTMLElement);
    expect(inner.activeElement?.id).toBe('inner');
  });

  it('goes round a component holding the focus itself, in the shadow root of the component holding the trap', async () => {
    const host = document.body.appendChild(document.createElement('x-panel'));
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<div><input id="field"><x-button tabindex="0"></x-button></div>';
    const button = root.querySelector<HTMLElement>('x-button')!;
    button.attachShadow({ mode: 'open' }).innerHTML = '<span>label</span>';
    const trap = new FocusTrap(root.querySelector('div')!);
    await activate(trap);
    expect(root.activeElement?.id).toBe('field');

    // The button holds the focus itself: Tab goes round to the first element
    const event = tab(trap, button);
    expect(event.defaultPrevented).toBe(true);
    expect(root.activeElement?.id).toBe('field');
  });

  it('brings back a focus moving outside, leaving the one moving inside', async () => {
    const { opener, container, trap } = create(BUTTONS);
    await activate(trap);
    const second = container.children[1] as HTMLElement;
    second.focus();

    focusIn(trap, second);
    expect(document.activeElement).toBe(second);

    opener.focus();
    focusIn(trap, opener);
    expect(document.activeElement?.id).toBe('a');
  });

  it('brings back a focus moving to another element of the shadow root holding it, which the document does not hear', async () => {
    const host = document.body.appendChild(document.createElement('x-panel'));
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<button id="outside">o</button><div>${BUTTONS}</div>`;
    const trap = new FocusTrap(root.querySelector('div')!);
    await activate(trap);
    const outside = root.querySelector<HTMLElement>('#outside')!;
    const heard = vi.fn();
    document.addEventListener('focusin', heard, { capture: true });

    outside.focus();
    // The browser stops a focusin whose target and related target are the same host at the shadow root
    outside.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: false }));
    expect(root.activeElement?.id).toBe('a');

    // Moved to the document, as @@portal does, it stops listening to the shadow root of its activation
    document.body.append(trap['_container']);
    trap.update(false, false);
    outside.focus();
    outside.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: false }));
    expect(root.activeElement?.id).toBe('outside');
    document.removeEventListener('focusin', heard, { capture: true });
  });

  it('handles once a focusin heard by the shadow root holding it then by the document', async () => {
    const host = document.body.appendChild(document.createElement('x-panel'));
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<button id="outside">o</button><div>${BUTTONS}</div>`;
    const trap = new FocusTrap(root.querySelector('div')!);
    await activate(trap);
    const focus = vi.spyOn(root.querySelector<HTMLElement>('#a')!, 'focus');
    document.addEventListener('focusin', trap, { capture: true });

    root.querySelector<HTMLElement>('#outside')!.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));

    expect(focus).toHaveBeenCalledOnce();
    document.removeEventListener('focusin', trap, { capture: true });
    trap.update(false, false);
  });

  it('lets only the innermost active trap keep the focus, the outer one again once it is deactivated', async () => {
    const outer = create(BUTTONS);
    await activate(outer.trap);
    const inner = create('<button id="x">x</button><button id="y">y</button>');
    await activate(inner.trap);
    expect(document.activeElement?.id).toBe('x');

    const third = outer.container.lastElementChild as HTMLElement;
    expect(tab(outer.trap, third).defaultPrevented).toBe(false);
    focusIn(outer.trap, outer.opener);
    focusIn(inner.trap, outer.opener);
    expect(document.activeElement?.id).toBe('x');

    inner.trap.update(false, false);
    expect(tab(outer.trap, third).defaultPrevented).toBe(true);
    outer.trap.update(false, false);
  });

  /**
   * Activates the trap of a container, then the ones of the containers given, each one from the first button of the one
   * before it, as a dialog opened by another one.
   */
  async function nest(...htmls: string[]) {
    const outer = create(BUTTONS);
    outer.opener.focus();
    await activate(outer.trap);
    const traps = [outer.trap];
    for (const html of htmls) {
      const { trap } = create(html);
      await activate(trap);
      traps.push(trap);
    }

    return { opener: outer.opener, container: outer.container, traps };
  }

  it('leaves the focus to the trap activated after it when deactivated first, which gives it back in its turn', async () => {
    const { opener, traps: [outer, inner] } = await nest('<button id="x">x</button>');
    const focus = vi.spyOn(opener, 'focus');

    outer.update(false, true);
    expect(focus).not.toHaveBeenCalled();
    expect(document.activeElement?.id).toBe('x');

    inner.update(false, true);
    expect(document.activeElement).toBe(opener);
  });

  it('gives back the focus a trap deactivated under it owed, whatever its own restoreFocus and through the traps between them', async () => {
    const { opener, traps: [outer, middle, inner] } = await nest('<button id="x">x</button>', '<button id="y">y</button>');

    outer.update(false, true);
    middle.update(false, false);
    expect(document.activeElement?.id).toBe('y');

    inner.update(false, false);
    expect(document.activeElement).toBe(opener);
  });

  it('gives the focus back to the element holding it before itself when the trap deactivated under it did not restore it, or owed it to an element gone', async () => {
    const first = await nest('<button id="x">x</button>');
    first.traps[0].update(false, false);
    first.traps[1].update(false, true);
    expect(document.activeElement?.id).toBe('a');

    document.body.replaceChildren();
    const second = await nest('<button id="x">x</button>', '<button id="y">y</button>');
    second.traps[1].update(false, true);
    second.traps[0].update(false, false);
    second.traps[2].update(false, false);
    expect(document.activeElement?.id).toBe('a');

    document.body.replaceChildren();
    const third = await nest('<button id="x">x</button>');
    third.traps[0].update(false, true);
    third.opener.remove();
    third.traps[1].update(false, true);
    expect(document.activeElement?.id).toBe('a');
  });

  it('gives the focus to the element it would end on with the traps deactivated last first, when the one a trap owed cannot take it', async () => {
    // Nothing holds the focus when the first trap is activated: the browser gives none to the <body>
    const body = vi.spyOn(document.body, 'focus').mockImplementation(() => undefined);
    const outer = create('<button id="a1">a1</button>');
    outer.opener.remove();
    await activate(outer.trap);
    const inner = create('<button id="b1">b1</button>');
    inner.opener.remove();
    await activate(inner.trap);
    expect(document.activeElement?.id).toBe('b1');

    outer.trap.update(false, true);
    expect(document.activeElement?.id).toBe('b1');
    inner.trap.update(false, true);

    expect(body).toHaveBeenCalledOnce();
    expect(document.activeElement?.id).toBe('a1');
  });

  it('never counts the <body> owed as taking the focus, when it holds it once the container of the trap deactivated is removed', async () => {
    // Nothing holds the focus when the first trap is activated: the browser gives none to the <body>
    vi.spyOn(document.body, 'focus').mockImplementation(() => undefined);
    const outer = create('<button id="a1">a1</button>');
    outer.opener.remove();
    await activate(outer.trap);
    const inner = create('<button id="b1">b1</button>');
    inner.opener.remove();
    await activate(inner.trap);

    outer.trap.update(false, true);
    // Removed before its trap is deactivated, as a block no longer shown: the focus is lost
    inner.container.remove();
    expect(document.activeElement).toBe(document.body);
    inner.trap.update(false, true);

    expect(document.activeElement?.id).toBe('a1');
  });

  it('keeps what a trap owed when another one, activated before it and deactivated after it, owes an element gone', async () => {
    const { opener, traps: [drawer, filters, confirm] } = await nest('<button id="x">x</button>', '<button id="y">y</button>');
    opener.remove();

    filters.update(false, true);
    drawer.update(false, true);
    confirm.update(false, true);

    // The filters owed the element of the drawer holding the focus when they opened, the drawer an opener gone
    expect(document.activeElement?.id).toBe('a');
  });

  it('gives the focus to what the trap activated first owed, whatever the order the others handed theirs in, focusing none of the others', async () => {
    const { opener, traps: [outer, middle, inner] } = await nest('<button id="x">x</button>', '<button id="y">y</button>');
    const order = new Array<string>();
    [opener, ...document.querySelectorAll<HTMLElement>('#a, #x')].forEach(element => element.addEventListener('focus', () => order.push(element.id)));

    middle.update(false, true);
    outer.update(false, true);
    expect(order).toEqual([]);
    inner.update(false, true);

    // Where the traps deactivated last first would end, the outer one giving the focus to the opener last
    expect(order).toEqual(['opener']);
    expect(document.activeElement).toBe(opener);
  });

  it('gives the focus to the next element owed when one still in the document cannot take it', async () => {
    const { opener, traps: [outer, middle, inner] } = await nest('<button id="x">x</button>', '<button id="y">y</button>');
    const order = new Array<string>();
    [opener, ...document.querySelectorAll<HTMLElement>('#a, #x')].forEach(element => element.addEventListener('focus', () => order.push(element.id)));

    middle.update(false, true);
    outer.update(false, true);
    opener.disabled = true;
    inner.update(false, true);

    expect(order).toEqual(['a']);
    expect(document.activeElement?.id).toBe('a');
  });

  it('never gives the focus to an element a trap still active would bring it back from, the traps above it deactivated in any order', async () => {
    // A drawer staying open, a dialog it opened placed outside it (by @@portal), and a confirmation the dialog opened
    const drawer = create('<button id="d0">d0</button><button id="open1">open1</button>');
    await activate(drawer.trap);
    const openDialog = drawer.container.querySelector<HTMLElement>('#open1')!;
    openDialog.focus();
    const dialog = create('<button id="x0">x0</button>');
    await activate(dialog.trap);
    const confirm = create('<button id="c0">c0</button>');
    await activate(confirm.trap);
    const traps = [drawer.trap, dialog.trap, confirm.trap];
    traps.forEach(trap => document.addEventListener('focusin', trap, { capture: true }));
    const order = new Array<string>();
    document.querySelectorAll<HTMLElement>('#d0, #open1, #x0').forEach(element => element.addEventListener('focus', () => order.push(element.id)));

    dialog.trap.update(false, true);
    confirm.trap.update(false, true);

    expect(order).toEqual(['open1']);
    expect(document.activeElement).toBe(openDialog);
    traps.forEach(trap => document.removeEventListener('focusin', trap, { capture: true }));
    drawer.trap.update(false, false);
  });

  it('leaves the focus where the element owed first moves it as it takes it, as the traps deactivated last first would', async () => {
    const { opener, traps: [outer, middle, inner] } = await nest('<button id="x">x</button>', '<button id="y">y</button>');
    // The opener hands the focus over to a field as it gets it
    const field = document.body.appendChild(document.createElement('input'));
    field.id = 'field';
    opener.addEventListener('focus', () => field.focus());
    const order = new Array<string>();
    [field, ...document.querySelectorAll<HTMLElement>('#a, #x')].forEach(element => element.addEventListener('focus', () => order.push(element.id)));

    middle.update(false, true);
    outer.update(false, true);
    inner.update(false, true);

    expect(order).toEqual(['field']);
    expect(document.activeElement).toBe(field);
  });
});
