// @vitest-environment happy-dom
import type { _Context } from '@xaendar/core';
import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

/**
 * A `TrustedHTML` of the fake Trusted Types of these specs: the HTML and the name of the policy that created it.
 */
class FakeTrustedHtml {
  public constructor(public readonly html: string, public readonly policy: string) {}

  public toString(): string {
    return this.html;
  }
}

/**
 * Installs a fake `trustedTypes`, refusing the policies named in `refused`, and returns the HTML each policy created.
 */
function installTrustedTypes(refused: string[] = []): { createPolicy: ReturnType<typeof vi.fn> } {
  const createPolicy = vi.fn((name: string, rules: { createHTML(html: string): string }) => {
    if (refused.includes(name)) {
      throw new TypeError(`Policy ${name} disallowed`);
    }

    return { createHTML: (html: string) => new FakeTrustedHtml(rules.createHTML(html), name) };
  });
  vi.stubGlobal('trustedTypes', { createPolicy });
  return { createPolicy };
}

/**
 * Loads the modules again, so that they create their policies again, with the trustHtml of the same copy of SAFE_HTML.
 */
async function load(): Promise<typeof import('./inner-html.utils') & typeof import('../trust-html/trust-html.utils')> {
  vi.resetModules();
  return Object.assign({}, await import('./inner-html.utils'), await import('../trust-html/trust-html.utils'));
}

/**
 * An element recording what its `innerHTML` is assigned.
 */
function recordingElement(): { element: Element, assigned: unknown[] } {
  const assigned = new Array<unknown>();
  const element = { set innerHTML(value: unknown) { assigned.push(value); } } as unknown as Element;
  return { element, assigned };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('renderHtml', () => {
  it('renders the HTML sanitized, and returns what was removed', async () => {
    const { renderHtml } = await load();
    const element = document.createElement('div');
    element.innerHTML = '<span>old</span>';

    const report = renderHtml(element, '<b onclick="x()">a</b><script>s</script>', undefined, undefined);

    expect(element.innerHTML).toBe('<b>a</b>');
    expect(report).toEqual({ removedElements: ['script'], removedAttributes: ['b[onclick]'] });
  });

  it('sanitizes with the options given', async () => {
    const { renderHtml } = await load();
    const element = document.createElement('div');

    expect(renderHtml(element, '<p style="color: red">a</p>', { allowAttributes: ['style'] }, undefined)).toBeUndefined();
    expect(element.innerHTML).toBe('<p style="color: red">a</p>');
  });

  it('keeps the HTML inside the element, by its name', async () => {
    const { renderHtml } = await load();
    const list = document.createElement('ul');
    const item = document.createElement('li');

    expect(renderHtml(list, '<li>a</li>', undefined, undefined)).toBeUndefined();
    expect(renderHtml(item, '<li>a</li>', undefined, undefined)).toEqual({ removedElements: ['li'], removedAttributes: [] });
    expect([list.innerHTML, item.innerHTML]).toEqual(['<li>a</li>', 'a']);
  });

  it('empties the element for null and undefined', async () => {
    const { renderHtml } = await load();
    const element = document.createElement('div');
    element.innerHTML = 'old';

    renderHtml(element, null, undefined, undefined);
    expect(element.innerHTML).toBe('');
    element.innerHTML = 'old';
    renderHtml(element, undefined, undefined, undefined);
    expect(element.innerHTML).toBe('');
  });

  it('renders an HTML trusted as it is', async () => {
    const { renderHtml, trustHtml } = await load();
    const element = document.createElement('div');

    expect(renderHtml(element, trustHtml('<b onclick="go()">a</b>'), undefined, undefined)).toBeUndefined();
    expect(element.innerHTML).toBe('<b onclick="go()">a</b>');
  });

  it('renders what the sanitizer given returns, in place of its own, the options aside', async () => {
    const { renderHtml } = await load();
    const element = document.createElement('div');
    const sanitizer = vi.fn((html: string) => `${html}<i>!</i>`);

    expect(renderHtml(element, '<b onclick="go()">a</b>', { allowElements: ['x'] }, sanitizer)).toBeUndefined();
    expect(sanitizer).toHaveBeenCalledExactlyOnceWith('<b onclick="go()">a</b>');
    expect(element.innerHTML).toBe('<b onclick="go()">a</b><i>!</i>');
    renderHtml(element, null, undefined, sanitizer);
    expect(sanitizer).toHaveBeenCalledOnce();
    expect(element.innerHTML).toBe('');
  });

  it('writes a TrustedHTML of the policy of the HTML sanitized, or of the one of the HTML not sanitized', async () => {
    const { createPolicy } = installTrustedTypes();
    const { renderHtml, trustHtml, SANITIZED_HTML_POLICY, UNSANITIZED_HTML_POLICY } = await load();
    const { element, assigned } = recordingElement();

    renderHtml(element, '<b onclick="x()">a</b>', undefined, undefined);
    renderHtml(element, trustHtml('<i>t</i>'), undefined, undefined);
    renderHtml(element, 'c', undefined, html => html);
    renderHtml(element, 'd', undefined, undefined);

    expect(assigned).toEqual([
      new FakeTrustedHtml('<b>a</b>', SANITIZED_HTML_POLICY),
      new FakeTrustedHtml('<i>t</i>', UNSANITIZED_HTML_POLICY),
      new FakeTrustedHtml('c', UNSANITIZED_HTML_POLICY),
      new FakeTrustedHtml('d', SANITIZED_HTML_POLICY)
    ]);
    // Each policy is created once
    expect(createPolicy.mock.calls.map(([name]) => name)).toEqual([SANITIZED_HTML_POLICY, UNSANITIZED_HTML_POLICY]);
  });

  it('writes a string when the Content-Security-Policy does not allow the policy, trying to create it once', async () => {
    const { createPolicy } = installTrustedTypes(['xaendar#inner-html-unsafe']);
    const { renderHtml, trustHtml, SANITIZED_HTML_POLICY } = await load();
    const { element, assigned } = recordingElement();

    renderHtml(element, trustHtml('<i>t</i>'), undefined, undefined);
    renderHtml(element, trustHtml('<i>u</i>'), undefined, undefined);
    renderHtml(element, 'a', undefined, undefined);

    expect(assigned).toEqual(['<i>t</i>', '<i>u</i>', new FakeTrustedHtml('a', SANITIZED_HTML_POLICY)]);
    expect(createPolicy).toHaveBeenCalledTimes(2);
  });

  it('empties the element with the policy of the HTML sanitized, which a Content-Security-Policy may allow alone', async () => {
    const { createPolicy } = installTrustedTypes(['xaendar#inner-html-unsafe']);
    const { renderHtml, SANITIZED_HTML_POLICY } = await load();
    const { element, assigned } = recordingElement();

    renderHtml(element, null, undefined, undefined);
    renderHtml(element, '', undefined, html => html);

    expect(assigned).toEqual([new FakeTrustedHtml('', SANITIZED_HTML_POLICY), new FakeTrustedHtml('', SANITIZED_HTML_POLICY)]);
    expect(createPolicy.mock.calls.map(([name]) => name)).toEqual([SANITIZED_HTML_POLICY]);
  });
});

describe('releaseHtml', () => {
  /**
   * Lets the effects scheduled by a change run.
   */
  const flush = () => new Promise<void>(resolve => setTimeout(resolve));

  /**
   * Loads the modules again, along with the copy of `@xaendar/core` they import, and registers the directives of these
   * specs: `releasing` calls `releaseHtml` as it stops, `leaving` registers an exit never settling with `onLeave`.
   */
  async function loadWithCore() {
    const utils = await load();
    const core = await import('@xaendar/core');
    const { signal } = await import('@xaendar/reactivity');
    core._defineDirective('releasing', class extends core.CustomDirective {
      public onDestroy(): void {
        utils.releaseHtml(this.element);
      }
    });
    core._defineDirective('leaving', class extends core.CustomDirective {
      public onInit(): void {
        core.onLeave(this.element, () => new Promise<void>(() => undefined));
      }
    });
    return { utils, core, signal };
  }

  /**
   * Renders into a parent, in the document or not, an <article> holding an HTML, a conditional binding applying the
   * directive `releasing` while the signal returned holds.
   */
  async function renderBranch(connected: boolean) {
    const { utils, core, signal } = await loadWithCore();
    const enabled = signal(true);
    const parent = document.createElement('div');
    if (connected) {
      document.body.append(parent);
    }

    core._renderElement(parent, core._scope(null, { size: 6, nodes: 5 } as never), null, {
      tagName: 'article',
      slot: 5,
      conditionalBindings: [{ branches: [{ condition: () => enabled(), directives: [{ selector: 'releasing' }] }] }]
    });
    const element = parent.firstElementChild!;
    element.innerHTML = '<b>rich</b>';
    return { utils, enabled, parent, element };
  }

  it('empties the element with the policy of the HTML sanitized once a conditional binding no longer applies the directive, the element staying', async () => {
    const { createPolicy } = installTrustedTypes();
    const { utils, enabled, parent, element } = await renderBranch(true);

    enabled.set(false);
    await flush();

    expect(element.innerHTML).toBe('');
    expect(createPolicy.mock.calls.map(([name]) => name)).toEqual([utils.SANITIZED_HTML_POLICY]);
    parent.remove();
  });

  it('keeps the HTML of an element out of the document, as the ones of a component the branch destroyed', async () => {
    const { enabled, element } = await renderBranch(false);

    enabled.set(false);
    await flush();

    expect(element.innerHTML).toBe('<b>rich</b>');
  });

  it('keeps the HTML of an element a block removes, leaving with onLeave, whose directives stop while it stays', async () => {
    const { core, signal } = await loadWithCore();
    const shown = signal(true);
    const parent = document.body.appendChild(document.createElement('div'));
    const block = (parentNode: HTMLElement, parentContext: _Context, reference: Node | null) => {
      const context = core._scope(parentContext, { size: 6, nodes: 5 } as never);
      core._renderElement(parentNode, context, reference as Comment | null, { tagName: 'article', slot: 5, directives: [{ selector: 'leaving' }, { selector: 'releasing' }] });
      (parentNode.querySelector('article') as Element).innerHTML = '<b>rich</b>';
      return context;
    };
    core._if(parent, core._scope(null, { size: 8, nodes: 5, containers: 5 } as never), null, { branches: [{ condition: () => shown(), block }] });
    const element = parent.querySelector('article')!;

    shown.set(false);
    await flush();

    expect(element.isConnected).toBe(true);
    expect(element.innerHTML).toBe('<b>rich</b>');
    parent.remove();
  });
});
