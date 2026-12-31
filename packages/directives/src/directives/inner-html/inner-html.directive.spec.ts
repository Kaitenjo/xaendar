// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

// The namespace keeps the type of the symbol, which destructuring widens
const core = await import('@xaendar/core');
const { _renderElement, _resolveDirective, _scope, _setInput, _setReactiveInput, CustomDirective } = core;
const { signal } = await import('@xaendar/reactivity');
const { InnerHtmlDirective } = await import('./inner-html.directive');
const { trustHtml } = await import('../../utils/trust-html/trust-html.utils');

/**
 * Creates the directive applied to a new element, with the inputs given, as a template binds them.
 */
function apply(inputs: Record<string, unknown>): { directive: InstanceType<typeof InnerHtmlDirective>, element: HTMLElement } {
  const element = document.createElement('article');
  const directive = new InnerHtmlDirective();
  directive[core._SET_DIRECTIVE_ELEMENT] = element;
  for (const name in inputs) {
    setInput(directive, name, inputs[name]);
  }

  return { directive, element };
}

/**
 * Sets an input of the directive, as a template binding a literal does.
 */
function setInput(directive: InstanceType<typeof InnerHtmlDirective>, name: string, value: unknown): void {
  _setInput(undefined as never, directive, { name, value } as never);
}

/**
 * Lets the effects scheduled by a change run.
 */
const flush = () => new Promise<void>(resolve => setTimeout(resolve));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('InnerHtmlDirective', () => {
  it('is the custom directive of the selector innerHtml', () => {
    expect(_resolveDirective({ selector: 'innerHtml' }, CustomDirective, undefined)).toBe(InnerHtmlDirective);
  });

  it('names in development the tags the element cannot hold, once for each, never the ones removed for safety', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const root = document.createElement('app-comment').attachShadow({ mode: 'open' });
    const render = async (host: string, inputs: Record<string, unknown>): Promise<string> => {
      const element = root.appendChild(document.createElement(host));
      const directive = new InnerHtmlDirective();
      directive[core._SET_DIRECTIVE_ELEMENT] = element;
      Object.entries(inputs).forEach(([name, value]) => setInput(directive, name, value));
      directive.onInit();
      await flush();
      return element.innerHTML;
    };

    expect(await render('p', { html: '<p>a</p><p>b</p><ul><li>c</li></ul><script>d()</script><form>e</form>' })).toBe('abce');
    expect(warn.mock.calls).toEqual([['Xaendar: @@innerHtml on the <p> of <app-comment> wrote its HTML without the tags <p>, <ul>, <li>, which that element cannot hold: apply it to a <div> for blocks, a <ul> for an <li> without its list, a <tbody> for a <tr> without its table']]);

    await render('p', { html: '<p>a</p><h2>b</h2>' });
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenLastCalledWith(expect.stringContaining('without the tags <h2>, which'));

    await render('h2', { html: '<h2>a</h2>', options: { removeElements: ['h2'] } });
    await render('div', { html: '<p>a</p><script>b()</script>' });
    expect(warn).toHaveBeenCalledTimes(2);

    const { directive } = apply({ html: '<tr><td>a</td></tr>' });
    directive.onInit();
    await flush();
    expect(warn).toHaveBeenLastCalledWith(expect.stringMatching(/on the <article> wrote its HTML without the tags <tr>, <td>/));
    warn.mockRestore();
  });

  it('checks in development, once the template rendered the element, that it gave the element no content', () => {
    const checks = new Array<VoidFunction>();
    vi.stubGlobal('queueMicrotask', (check: VoidFunction) => checks.push(check));
    const empty = apply({ html: '<b>a</b>' });
    const filled = apply({ html: '<b>a</b>' });

    empty.directive.onInit();
    filled.directive.onInit();
    filled.element.append('fallback');

    expect(checks[0]).not.toThrow();
    expect(checks[1]).toThrow('@@innerHtml is applied to an <article> the template gives content');
  });

  it('follows the HTML changed before the template rendered the element, as by an effect of the flush rendering it', async () => {
    const checks = new Array<VoidFunction>();
    const queue = globalThis.queueMicrotask;
    // Only the checks wait: the effects run, as in the flush rendering the element, before the microtask of the check
    vi.stubGlobal('queueMicrotask', (task: VoidFunction) => task.toString().includes('assert') ? checks.push(task) : queue(task));
    const empty = apply({ html: '<b>a</b>' });
    const filled = apply({ html: '<b>a</b>' });

    empty.directive.onInit();
    filled.directive.onInit();
    filled.element.append('fallback');
    setInput(empty.directive, 'html', '<b>a</b><i>b</i> c');
    setInput(filled.directive, 'html', '<b>c</b>');
    await flush();
    expect(empty.element.childNodes).toHaveLength(3);
    expect(filled.element.innerHTML).toBe('<b>c</b>');

    expect(checks).toHaveLength(2);
    expect(checks[0]).not.toThrow();
    expect(checks[1]).toThrow('@@innerHtml is applied to an <article> the template gives content');

    setInput(empty.directive, 'html', '<b>d</b>');
    empty.element.append('added later, by the application');
    await flush();
    expect(empty.element.innerHTML).toBe('<b>d</b>');
  });

  it('stops the check of the content the template gives the element once it stops before the check runs', () => {
    const checks = new Array<VoidFunction>();
    vi.stubGlobal('queueMicrotask', (check: VoidFunction) => checks.push(check));
    const { directive, element } = apply({ html: '<b>a</b>' });

    directive.onInit();
    directive.onDestroy();
    element.append('the content of the template, the directive no longer applied');

    expect(checks[0]).not.toThrow();
  });

  it('empties its element when a conditional binding stops applying it, and renders the current HTML once applied again', async () => {
    const enabled = signal(true);
    const body = signal('<b>rich</b>');
    const parent = document.body.appendChild(document.createElement('div'));
    _renderElement(parent, _scope(null, { size: 6, nodes: 5 } as never), null, {
      tagName: 'article',
      slot: 5,
      conditionalBindings: [{
        branches: [{
          condition: () => enabled(),
          directives: [{ selector: 'innerHtml', attributes: [{ name: 'html', value: () => body(), setter: _setReactiveInput }] }]
        }]
      }]
    });
    const element = parent.firstElementChild!;
    expect(element.innerHTML).toBe('<b>rich</b>');

    enabled.set(false);
    await flush();
    expect(element.innerHTML).toBe('');
    body.set('<i>other</i>');
    await flush();
    expect(element.innerHTML).toBe('');

    enabled.set(true);
    await flush();
    expect(element.innerHTML).toBe('<i>other</i>');
    parent.remove();
  });

  it('renders the HTML sanitized as it starts, and again when it changes', async () => {
    const { directive, element } = apply({ html: '<b onclick="x()">a</b>' });

    directive.onInit();
    expect(element.innerHTML).toBe('<b>a</b>');
    setInput(directive, 'html', '<i>b</i>');
    await flush();

    expect(element.innerHTML).toBe('<i>b</i>');
  });

  it('renders with the options, the sanitizer or the trust given', async () => {
    const { directive, element } = apply({ html: '<p style="color: red">a</p>', options: { allowAttributes: ['style'] } });

    directive.onInit();
    expect(element.innerHTML).toBe('<p style="color: red">a</p>');
    setInput(directive, 'html', trustHtml('<b onclick="go()">t</b>'));
    await flush();
    expect(element.innerHTML).toBe('<b onclick="go()">t</b>');
    setInput(directive, 'html', '<i>s</i>');
    setInput(directive, 'sanitizer', (html: string) => `${html}!`);
    await flush();

    expect(element.innerHTML).toBe('<i>s</i>!');
  });

  it('dispatches sanitized with what the sanitizer removed, only when it removed something', async () => {
    const { directive, element } = apply({ html: '<p>a</p>' });
    const listener = vi.fn();
    element.addEventListener('sanitized', listener);

    directive.onInit();
    expect(listener).not.toHaveBeenCalled();
    setInput(directive, 'html', '<p onclick="x()">a<script>s</script></p>');
    await flush();

    expect(listener).toHaveBeenCalledOnce();
    expect(listener.mock.calls[0][0].detail).toEqual({ removedElements: ['script'], removedAttributes: ['p[onclick]'] });
  });

  it('renders again only when an input changes, not when a signal read by the HTML, the sanitizer or a listener does', async () => {
    const connected = new Signal.State(0);
    const sanitized = new Signal.State(0);
    const listened = new Signal.State(0);
    customElements.define('xd-reading-signal', class extends HTMLElement {
      connectedCallback() {
        connected.get();
      }
    });
    const sanitizer = vi.fn((html: string) => {
      sanitized.get();
      return html;
    });
    const { directive, element } = apply({ html: trustHtml('<xd-reading-signal></xd-reading-signal>') });
    document.body.append(element);
    const listener = vi.fn(() => listened.get());
    element.addEventListener('sanitized', listener);
    const render = vi.spyOn(directive as unknown as { _render: VoidFunction }, '_render');

    directive.onInit();
    connected.set(1);
    await flush();
    expect(render).toHaveBeenCalledOnce();

    setInput(directive, 'sanitizer', sanitizer);
    setInput(directive, 'html', '<i>a</i>');
    await flush();
    sanitized.set(1);
    await flush();
    expect(render).toHaveBeenCalledTimes(2);

    setInput(directive, 'sanitizer', undefined);
    setInput(directive, 'html', '<b onclick="x()">b</b>');
    await flush();
    listened.set(1);
    await flush();
    expect(render).toHaveBeenCalledTimes(3);
    expect(sanitizer).toHaveBeenCalledOnce();
    expect(listener).toHaveBeenCalledOnce();
    element.remove();
  });

  it('writes the HTML at once on the server, where the effects do not run, without an effect, dispatching nothing', () => {
    const { directive, element } = apply({ html: '<b onclick="x()">a</b>' });
    const dispatch = vi.spyOn(element, 'dispatchEvent');
    const effect = vi.spyOn(directive, 'effect');
    // As in a spec rendering a component as the server does, where the window of the test is there
    const browser = core._setComponentRuntime({ ...core._getComponentRuntime(), createComponent: vi.fn<never>() });

    directive.onInit();
    core._setComponentRuntime(browser);

    expect(element.innerHTML).toBe('<b>a</b>');
    expect(effect).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
  });
});
