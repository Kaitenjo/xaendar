// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

const { activeElement, focus } = await import('./focus.util');
const { press, tab } = await import('./keyboard.util');

/**
 * Creates a container in the body holding the HTML given.
 */
function container(html: string): HTMLElement {
  const element = document.body.appendChild(document.createElement('div'));
  element.innerHTML = html;
  return element;
}

/**
 * Gives the element of an id.
 */
const byId = <E extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as E;

/**
 * Records the keyboard events and the clicks reaching the document, as `<type> <key> <id of the target>`.
 */
function record(): string[] {
  const events = new Array<string>();
  const listener = (event: Event) => {
    const target = event.composedPath()[0] as Element;
    events.push(`${event.type}${event instanceof KeyboardEvent ? ` ${event.key}` : ''} ${target.id || target.localName}`);
  };
  for (const type of ['keydown', 'keyup', 'click']) {
    document.addEventListener(type, listener, { capture: true });
    cleanups.push(() => document.removeEventListener(type, listener, { capture: true }));
  }

  return events;
}

/**
 * What the specs undo once they ran.
 */
const cleanups = new Array<() => void>();

afterEach(() => {
  cleanups.splice(0).forEach(cleanup => cleanup());
  (document.activeElement as HTMLElement | null)?.blur();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('press', () => {
  it('dispatches a keydown and a keyup bubbling out of the shadow roots, cancelable, in the exact case of the browser', () => {
    const host = container('<x-host></x-host>').firstElementChild!;
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<input id="inner">';
    const input = root.querySelector('input')!;
    focus(input);
    const seen = new Array<KeyboardEvent>();
    host.addEventListener('keydown', event => seen.push(event as KeyboardEvent));

    const event = press('control.shift.arrowright', undefined, { repeat: true });
    expect(seen).toEqual([event]);
    expect(event.composedPath()[0]).toBe(input);
    expect([event.key, event.code, event.ctrlKey, event.shiftKey, event.altKey, event.metaKey, event.repeat]).toEqual(['ArrowRight', 'ArrowRight', true, true, false, false, true]);
    expect([event.bubbles, event.composed, event.cancelable, event.defaultPrevented]).toEqual([true, true, true, false]);
  });

  it('presses the key on the element given, else on the element holding the focus, else on the body', () => {
    container('<button id="a">a</button><button id="b">b</button>');
    const events = record();

    press('x');
    focus(byId('a'));
    press('y');
    press('z', byId('b'));
    expect(events).toEqual(['keydown x body', 'keyup x body', 'keydown y a', 'keyup y a', 'keydown z b', 'keyup z b']);

    vi.spyOn(document, 'activeElement', 'get').mockReturnValue(null);
    events.length = 0;
    press('w');
    expect(events).toEqual(['keydown w body', 'keyup w body']);
  });

  it('returns the keydown, whose defaultPrevented tells a listener prevented it, which runs no default action', () => {
    container('<button id="button">b</button>');
    byId('button').addEventListener('keydown', event => event.preventDefault());
    const events = record();

    expect(press('enter', byId('button')).defaultPrevented).toBe(true);
    expect(press('space', byId('button')).defaultPrevented).toBe(true);
    expect(events).toEqual(['keydown Enter button', 'keyup Enter button', 'keydown   button', 'keyup   button']);
  });

  it('clicks a button, a link or an input button on Enter', () => {
    container('<button id="button">b</button><a id="link" href="#">l</a><a id="anchor">a</a><input id="reset" type="reset"><div id="div" tabindex="0">d</div>');
    const events = record();

    for (const id of ['button', 'link', 'anchor', 'reset', 'div']) {
      press('enter', byId(id));
    }
    expect(events.filter(event => event.startsWith('click'))).toEqual(['click button', 'click link', 'click reset']);
  });

  it('runs no default action with Control, Alt or Meta held', () => {
    container('<button id="button">b</button>');
    const events = record();

    press('control.enter', byId('button'));
    press('alt.enter', byId('button'));
    press('meta.space', byId('button'));
    expect(events.filter(event => event.startsWith('click'))).toEqual([]);
  });

  it('clicks a button, an input button, a checkbox or a radio on Space, once released, unless the keyup is prevented', () => {
    container('<button id="button">b</button><input id="check" type="checkbox"><input id="radio" type="radio"><input id="submit" type="button"><input id="text"><a id="link" href="#">l</a>');
    const events = record();

    press('space', byId('button'));
    expect(events).toEqual(['keydown   button', 'keyup   button', 'click button']);
    for (const id of ['check', 'radio', 'submit', 'text', 'link']) {
      press('space', byId(id));
    }
    expect(events.filter(event => event.startsWith('click'))).toEqual(['click button', 'click check', 'click radio', 'click submit']);
    expect([byId<HTMLInputElement>('check').checked, byId<HTMLInputElement>('radio').checked]).toEqual([true, true]);

    byId('check').addEventListener('keyup', event => event.preventDefault());
    press('space', byId('check'));
    expect(byId<HTMLInputElement>('check').checked).toBe(true);
  });

  it('activates nothing on Space when the focus moved to another element before the keyup, which then reaches it', () => {
    container('<button id="button">b</button><button id="other">o</button>');
    focus(byId('button'));
    byId('button').addEventListener('keydown', () => byId('other').focus());
    const events = record();

    press('space');
    expect(events).toEqual(['keydown   button', 'keyup   other']);
  });

  it('submits a form on Enter in a field of a line of text, through its first submit button', () => {
    container([
      '<form id="form"><input id="name"><textarea id="area"></textarea><input id="check" type="checkbox">',
      '<button id="plain" type="button">p</button><button id="save">s</button><button id="other">o</button></form>',
      '<input id="outside">'
    ].join(''));
    const submitters = new Array<string>();
    byId('form').addEventListener('submit', event => {
      event.preventDefault();
      submitters.push((event as SubmitEvent).submitter?.id ?? 'none');
    });

    for (const id of ['name', 'area', 'check', 'outside']) {
      press('enter', byId(id));
    }
    expect(submitters).toEqual(['save']);
  });

  it('dispatches the keypress of Enter, which prevents what the key does', () => {
    container('<form id="form"><input id="name"></form><button id="button">b</button>');
    const submitted = vi.fn((event: Event) => event.preventDefault());
    byId('form').addEventListener('submit', submitted);
    const pressed = new Array<string>();
    const prevent = (event: KeyboardEvent): void => event.preventDefault();
    document.body.addEventListener('keypress', event => pressed.push(`${event.key} ${(event.target as Element).id} ${event.composed}`));

    press('enter', byId('name'));
    expect(submitted).toHaveBeenCalledOnce();
    byId('name').addEventListener('keypress', prevent);
    expect(press('enter', byId('name')).defaultPrevented).toBe(false);
    expect(submitted).toHaveBeenCalledOnce();

    press('a', byId('name'));
    press('control.enter', byId('name'));
    byId('name').addEventListener('keydown', prevent);
    press('enter', byId('name'));
    expect(pressed).toEqual(['Enter name true', 'Enter name true']);
  });

  it('submits on Enter a form with fields named as what it reads, which the browser gives in place of its members', () => {
    container('<form id="form"><input id="name"></form>');
    const form = byId('form');
    for (const name of ['getRootNode', 'elements', 'requestSubmit']) {
      Object.defineProperty(form, name, { configurable: true, value: byId('name') });
    }

    const submitted = vi.fn((event: Event) => event.preventDefault());
    form.addEventListener('submit', submitted);
    press('enter', byId('name'));
    expect(submitted).toHaveBeenCalledOnce();
  });

  it('submits through an input submit, an image button or a button outside naming the form, and does nothing through a disabled one', () => {
    container([
      '<form id="submit-form"><input id="a"><input id="submit" type="submit"></form>',
      '<form id="image-form"><input id="b"><input id="image" type="image"></form>',
      '<form id="disabled-form"><input id="c"><button id="disabled" disabled>d</button></form>',
      '<form id="owned-form"><input id="d"></form><button id="owner" form="owned-form">o</button>'
    ].join(''));
    const submitted = new Array<string>();
    for (const form of Array.from(document.forms)) {
      form.addEventListener('submit', event => {
        event.preventDefault();
        submitted.push(form.id);
      });
    }
    const events = record();

    for (const id of ['a', 'b', 'c', 'd']) {
      press('enter', byId(id));
    }
    // happy-dom submits no form on the click of an image button, which the browser does
    expect(submitted).toEqual(['submit-form', 'owned-form']);
    expect(events.filter(event => event.startsWith('click'))).toEqual(['click submit', 'click image', 'click owner']);
  });

  it('submits a form without submit button only when the field is the only one of its kind', () => {
    container('<form id="single"><input id="only" type="email"><input type="checkbox"></form><form id="many"><input id="first"><input type="password"></form>');
    const submitted = new Array<string>();
    for (const form of Array.from(document.forms)) {
      form.addEventListener('submit', event => {
        event.preventDefault();
        submitted.push(form.id);
      });
    }

    press('enter', byId('only'));
    press('enter', byId('first'));
    expect(submitted).toEqual(['single']);
  });

  it('moves the focus on Tab, the keyup reaching the element focused', () => {
    container('<button id="a">a</button><button id="b">b</button>');
    focus(byId('a'));
    const events = record();

    const event = press('tab');
    expect(event.defaultPrevented).toBe(false);
    expect(activeElement()).toBe(byId('b'));
    expect(events).toEqual(['keydown Tab a', 'keyup Tab b']);
    press('shift.tab');
    expect(activeElement()).toBe(byId('a'));
  });
});

describe('tab', () => {
  it('warns that the document does not hold the focus only when moving the focus did not give it', () => {
    container('<button id="a">a</button><button id="b">b</button>');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let held = false;
    vi.spyOn(document, 'hasFocus').mockImplementation(() => held);
    byId('a').addEventListener('focus', () => held = true);
    byId('b').addEventListener('focus', () => held = false);

    tab();
    expect(warn).not.toHaveBeenCalled();
    tab();
    expect(warn).toHaveBeenCalledOnce();
  });

  it('moves the focus through the elements the Tab key reaches, forward and backward, never going round', () => {
    container('<button id="a">a</button><span>text</span><button id="disabled" disabled>d</button><input id="b"><div id="c" tabindex="0">c</div><div id="skipped" tabindex="-1">s</div>');

    expect(tab()).toBe(byId('a'));
    expect(tab()).toBe(byId('b'));
    expect(tab()).toBe(byId('c'));
    expect(tab()).toBeNull();
    expect(activeElement()).toBe(document.body);

    expect(tab({ shift: true })).toBe(byId('c'));
    expect(tab({ shift: true })).toBe(byId('b'));
    expect(tab({ shift: true })).toBe(byId('a'));
    expect(tab({ shift: true })).toBeNull();
  });

  it('moves from an element the Tab key does not reach to its neighbours', () => {
    container('<button id="a">a</button><h2 id="title" tabindex="-1">t</h2><button id="b">b</button>');
    focus(byId('title'));

    expect(tab()).toBe(byId('b'));
    focus(byId('title'));
    expect(tab({ shift: true })).toBe(byId('a'));
  });

  it('goes through the shadow roots of the components and the elements assigned to their slots', () => {
    const element = container('<button id="before">b</button><x-card><input id="slotted"></x-card><button id="after">a</button>');
    const root = element.querySelector('x-card')!.attachShadow({ mode: 'open' });
    root.innerHTML = '<button id="close">x</button><slot></slot><button id="ok">ok</button>';

    expect([tab(), tab(), tab(), tab(), tab()].map(focused => focused?.id)).toEqual(['before', 'close', 'slotted', 'ok', 'after']);
    expect(document.activeElement).toBe(byId('after'));
  });

  it('goes over the shadow root of a host not rendered and the elements assigned to a slot not rendered, which happy-dom tells shown', () => {
    const element = container('<button id="before">b</button><x-hidden style="display: none"></x-hidden><x-boxed><button id="slotted">s</button></x-boxed><button id="after">a</button>');
    element.querySelector('x-hidden')!.attachShadow({ mode: 'open' }).innerHTML = '<button id="inner">i</button>';
    element.querySelector('x-boxed')!.attachShadow({ mode: 'open' }).innerHTML = '<div style="display: none"><slot></slot></div>';

    expect([tab(), tab(), tab()].map(focused => focused?.id)).toEqual(['before', 'after', undefined]);
    focus(byId('before'));
    press('Tab');
    expect(activeElement()).toBe(byId('after'));
  });

  it('lets a focus trap hold the focus at its ends, preventing the Tab key there', () => {
    container('<button id="outside">o</button><div id="dialog"><button id="first">f</button><input id="middle"><button id="last">l</button></div>');
    const dialog = byId('dialog');
    dialog.addEventListener('keydown', event => {
      const items = [byId('first'), byId('middle'), byId('last')];
      const active = activeElement();
      if (event.key === 'Tab' && active === items[event.shiftKey ? 0 : 2]) {
        event.preventDefault();
        items[event.shiftKey ? 2 : 0].focus();
      }
    });
    focus(byId('first'));

    expect(tab()).toBe(byId('middle'));
    expect(tab()).toBe(byId('last'));
    expect(tab()).toBe(byId('first'));
    expect(tab({ shift: true })).toBe(byId('last'));
    expect(tab({ shift: true })).toBe(byId('middle'));
  });

  it('lets the focus escape a dialog no focus trap holds', () => {
    container('<div id="dialog"><button id="only">o</button></div><button id="outside">o</button>');
    focus(byId('only'));

    expect(tab()).toBe(byId('outside'));
  });

  it('throws on an element with a positive tabindex, whose order it does not follow', () => {
    container('<button id="a">a</button><span tabindex="2">s</span><button tabindex="1">b</button>');

    expect(() => tab()).toThrow('tab: <span> has a positive tabindex');
    byId('a').setAttribute('tabindex', '3');
    expect(() => tab()).toThrow('tab: <button id="a"> has a positive tabindex');
  });

  it('gives null when nothing can take the focus', () => {
    container('<span>text</span>');

    expect(tab()).toBeNull();
    vi.spyOn(document, 'activeElement', 'get').mockReturnValue(null);
    expect(tab()).toBeNull();
  });
});
