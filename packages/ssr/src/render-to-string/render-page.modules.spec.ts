import type { ComponentOrDirectiveMetadata, ContextCache } from '@xaendar/compiler';
import { describe, expect, it, vi } from 'vitest';
import type { ServerPage } from '../types/server-page.type';
import type { ServerRenderFunction } from '../types/server-render-function.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadSignals();
  loadServerDom();
});

const core = await import('@xaendar/core');
const ssr = await import('@xaendar/ssr');
const { resource } = await import('@xaendar/core/signals');
const { compileServer } = await import('@xaendar/ssr-compiler');
const { CustomElement } = core;
const { _defineServerRender, renderPage } = ssr;

/**
 * Defines a component whose browser files are named like it, with its template, which imports the components of the
 * selectors given.
 */
async function define(name: string, component: new () => InstanceType<typeof CustomElement>, template: string, components: string[] = [], signals: string[] = []): Promise<void> {
  const cache = { getImport: async (imported: string) => ({ type: 'component', selector: `modules-${components[Number(imported.slice('Imported'.length))]}`, properties: new Map() }) as unknown as ComponentOrDirectiveMetadata } as unknown as ContextCache;
  const declarations = components.length ? `@import { ${components.map((_, index) => `Imported${index}`).join(', ')} } from './imported'` : '';
  const code = await compileServer(`${declarations}${template}`, { signals, templateDir: '/', cache });
  const helpers: Record<string, unknown> = Object.assign({}, core, ssr);
  const render = new Function(...Object.keys(helpers), `${code.split('\n').filter(line => !line.startsWith('import ')).join('\n')}\nreturn render;`)(...Object.values(helpers)) as ServerRenderFunction;
  customElements.define(`modules-${name}`, component);
  _defineServerRender(component, render, undefined, [`/${name}.js`, '/shared.js']);
}

describe('renderPage(), the modules the browser needs', () => {
  it('preloads the files of the components rendered, each once, after the links of the page', async () => {
    class Home extends CustomElement {
      public onInit(): void {
        (this.parentNode as unknown as Record<symbol, ServerPage>)[Symbol.for('xaendar.page')].links = [{ rel: 'canonical', href: '/' }];
      }
    }
    await define('item', class extends CustomElement { }, '<b></b>');
    await define('unused', class extends CustomElement { }, '<b></b>');
    await define('home', Home, '<modules-item></modules-item><modules-item></modules-item>@if (globalThis.missing) {<modules-unused></modules-unused>}', ['item', 'unused']);

    expect((await renderPage(Home)).links).toEqual([
      { rel: 'canonical', href: '/' },
      { rel: 'modulepreload', href: '/home.js' },
      { rel: 'modulepreload', href: '/shared.js' },
      { rel: 'modulepreload', href: '/item.js' }
    ]);
  });

  it('leaves out the content of a @hydrate, its parts rendered later included, whose inline styles stay in the tree around', async () => {
    class Slow extends CustomElement {
      public readonly data = resource(() => 1, () => Promise.resolve('data'), { owner: this });
    }
    class Lazy extends CustomElement { }
    await define('leaf', class extends CustomElement { }, '<i style="color: red">leaf</i>');
    await define('slow', Slow, '{ data() }<modules-leaf></modules-leaf>', ['leaf'], ['data']);
    await define('eager', class extends CustomElement { }, '<b></b>');
    await define('lazy', Lazy, '@hydrate (visible) {<p style="color: red"></p>@hydrate (idle) {<modules-slow></modules-slow>}}<p style="color: red"></p><modules-eager></modules-eager>', ['slow', 'eager']);

    const { html, links } = await renderPage(Lazy);
    expect(links?.map(({ href }) => href)).toEqual(['/lazy.js', '/shared.js', '/eager.js']);
    expect(html).toContain('<modules-lazy><template shadowrootmode="open"><style data-xd-style="">:is([data-xd-style="0"],#a#b#c#d#e){color: red;}</style><!--xd-h--><p data-xd-style="0"></p>');
    expect(html).toContain('<!--/xd-h--><p data-xd-style="0"></p>');
    expect(html).toContain('<!---->data<modules-leaf>');
  });
});
