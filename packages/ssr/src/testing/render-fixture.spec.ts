import type { ContextCache } from '@xaendar/compiler';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ServerRenderFunction } from '../types/server-render-function.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadSignals();
  loadServerDom();
});

const core = await import('@xaendar/core');
const ssr = await import('@xaendar/ssr');
const { resource, signal } = await import('@xaendar/reactivity');
const { compileServer } = await import('@xaendar/ssr-compiler');
const { renderFixture, stripMarkers } = await import('@xaendar/ssr/testing');
const { EVENT_CONTRACT_SCRIPT } = await import('../utils/inline-scripts/inline-scripts.util');
const { CustomElement } = core;

/**
 * Compiles a template for the server and evaluates its code, the imports of the runtime helpers given as parameters.
 */
async function compile(source: string, signals: string[] = []): Promise<ServerRenderFunction> {
  const code = await compileServer(source, { signals, templateDir: '/', cache: {} as ContextCache });
  const body = `${code.split('\n').filter(line => !line.startsWith('import ')).join('\n')}\nreturn render;`;
  const helpers: Record<string, unknown> = Object.assign({}, core, ssr);
  return new Function(...Object.keys(helpers), body)(...Object.values(helpers));
}

let run = 0;

/**
 * Defines a component of the current test, rendered with a template.
 */
async function define<C extends InstanceType<typeof CustomElement>>(Component: new () => C, template: string, signals: string[] = []): Promise<new () => C> {
  customElements.define(`x-fixture-${++run}`, Component);
  ssr._defineServerRender(Component, await compile(template, signals));
  return Component;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('renderFixture', () => {
  it('renders the component on the server, its HTML without the event contract, its markup without the markers', async () => {
    /**
     * A greeting of a name, listening to its button.
     */
    class Greeting extends CustomElement {
      public name = signal('Ada');
      public shown = true;

      public greet(): void {
        this.name.set('Bob');
      }
    }
    const Component = await define(Greeting, '@if (shown) {<p>Hello { name() }!</p>}<button (click)="greet()">Greet</button>', ['name']);

    const { html, page, warnings, markup } = await renderFixture(Component, undefined, { state: { theme: 'dark' } });

    const tag = `x-fixture-${run}`;
    expect(html).toBe(`<${tag}><template shadowrootmode="open"><!--xd-if:0--><p>Hello <!---->Ada<!---->!</p><!--/xd-if--><button>Greet</button></template></${tag}><script type="application/json" data-xd-state>{"theme":"dark"}</script>`);
    expect(page.html).toContain(EVENT_CONTRACT_SCRIPT);
    expect(page.status).toBe(200);
    expect(markup()).toBe(`<${tag}><template shadowrootmode="open"><p>Hello Ada!</p><button>Greet</button></template></${tag}><script type="application/json" data-xd-state>{"theme":"dark"}</script>`);
    expect(warnings).toEqual([]);
  });

  it('keeps the event contract when asked', async () => {
    const Component = await define(class extends CustomElement { }, '<b>static</b>');

    const { html, page } = await renderFixture(Component, undefined, { contract: true, nonce: 'n' });

    expect(html).toBe(page.html);
    expect(html).toContain(`<script nonce="n">(${EVENT_CONTRACT_SCRIPT})(`);
  });

  it('collects the warnings written while it renders, still writing them', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    /**
     * A component whose two resources give the same key with other values, which the transfer state leaves out.
     */
    class Twice extends CustomElement {
      public readonly first = resource(() => 1, () => 1, { owner: this, key: 'twice' });
      public readonly second = resource(() => 1, () => 2, { owner: this, key: 'twice' });
    }
    const Component = await define(Twice, '<b>{ first.value }</b>');

    const { warnings } = await renderFixture(Component);

    expect(warnings).toEqual(['Xaendar: two resources of the page give the key twice with other values: it is not transferred, the browser loads again every resource giving it. Give each data a key of its own']);
    expect(warn).toHaveBeenCalledWith(warnings[0]);
  });

  it('gives fixtures rendered at the same time every warning written meanwhile, putting console.warn back once the last one is over', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let release!: VoidFunction;
    const released = new Promise<void>(resolve => release = resolve);

    /**
     * A component warning as it starts, then waiting for its resource.
     */
    class Slow extends CustomElement {
      public readonly data = resource(() => 1, () => released.then(() => 'slow'), { owner: this });

      public onInit(): void {
        console.warn('Xaendar: slow');
      }
    }

    /**
     * A component warning as it starts.
     */
    class Fast extends CustomElement {
      public onInit(): void {
        console.warn('Xaendar: fast');
      }
    }
    const SlowComponent = await define(Slow, '<b>{ data() }</b>');
    const FastComponent = await define(Fast, '<b>fast</b>');

    const slow = renderFixture(SlowComponent);
    const fast = await renderFixture(FastComponent);

    expect(console.warn).not.toBe(warn);
    release();
    const { warnings, markup } = await slow;

    expect(fast.warnings).toEqual(['Xaendar: slow', 'Xaendar: fast']);
    expect(warnings).toEqual(['Xaendar: slow', 'Xaendar: fast']);
    expect(markup()).toContain('<b>slow</b>');
    expect(console.warn).toBe(warn);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('sets the inputs given, and puts console.warn back when the rendering throws', async () => {
    const warn = console.warn;

    /**
     * A component throwing as it renders.
     */
    class Failing extends CustomElement {
      public onInit(): void {
        console.warn('Xaendar: about to fail', 1);
        throw new Error('render failed');
      }
    }
    const Component = await define(Failing, '<b></b>');
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const spy = console.warn;

    await expect(renderFixture(Component)).rejects.toThrow('render failed');
    expect(console.warn).toBe(spy);
    expect(spy).toHaveBeenCalledWith('Xaendar: about to fail', 1);
    vi.restoreAllMocks();
    expect(console.warn).toBe(warn);
  });
});

describe('stripMarkers', () => {
  it('removes the markers of the texts and of every block, keeping the other comments and the attributes of the server', () => {
    expect(stripMarkers('<p data-xd-style="0"><!---->Hi <!--xd-if:0--><b>x</b><!--/xd-if--><!--note--><!--xd-for--><!--xd-item:n1-->a<!--/xd-for--></p>'))
      .toBe('<p data-xd-style="0">Hi <b>x</b><!--note-->a</p>');
  });

  it('keeps a comment named like no block, and a comment left open', () => {
    expect(stripMarkers('<!--xd-unknown--><!--/xd-s--><!--xd-t:1-->x<!--xd-if')).toBe('<!--xd-unknown-->x<!--xd-if');
  });
});
