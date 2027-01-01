import { values, type RenderedPage } from '@xaendar/common';
import { _SSR_MARKERS, type CustomElement } from '@xaendar/core';
import { _createFixtureProviders, type _FixtureProvidersOption } from '@xaendar/core/testing';
import type { Constructor } from '@xaendar/types';
import type { RenderInputs } from '../types/render-inputs.type';
import type { RenderOptions } from '../types/render-options.type';
import type { ServerFixture } from '../types/server-fixture.type';
import { _eventContractOf } from '../utils/event-contract/event-contract.util';
import { renderInPageLocale } from '../utils/page-rendering/page-rendering.util';
import { collectWarnings } from './global-collectors';

/**
 * The names of the blocks the comments of the server mark (`xd-if`, `xd-for`…), the one of the texts (`<!---->`)
 * left out.
 */
const MARKERS: ReadonlySet<string> = new Set(values(_SSR_MARKERS).filter(marker => marker !== _SSR_MARKERS.text));

/**
 * Tells whether the data of a comment is one of the markers of the server (see `_SSR_MARKERS` of `@xaendar/core`): the
 * empty one before a text, or the name of a block, after a `/` for its end, followed by `:` and its detail.
 *
 * @param data - The data of the comment.
 * @returns `true` for a marker.
 */
export function isMarker(data: string): boolean {
  const name = data.startsWith('/') ? data.slice(1) : data;
  const colon = name.indexOf(':');
  return data === _SSR_MARKERS.text || MARKERS.has(colon < 0 ? name : name.slice(0, colon));
}

/**
 * Removes from HTML rendered on the server the comments marking its dynamic parts for the browser: the ones before the
 * texts (`<!---->`) and the ones opening and closing the blocks (`<!--xd-if:0-->`, `<!--/xd-for-->`, see
 * `_SSR_MARKERS` of `@xaendar/core`). The other comments, and the `data-xd-*` attributes, stay.
 *
 * @example
 * ```ts
 * expect(stripMarkers('<p><!---->Hello <!--xd-if:0--><b>Ada</b><!--/xd-if--></p>')).toBe('<p>Hello <b>Ada</b></p>');
 * ```
 *
 * @param html - The HTML.
 * @returns The HTML without the markers.
 */
export function stripMarkers(html: string): string {
  let stripped = '';
  let from = 0;
  for (let start = html.indexOf('<!--'); start >= 0; start = html.indexOf('<!--', from)) {
    const end = html.indexOf('-->', start + 4);
    if (end < 0) {
      break;
    }

    const next = end + 3;
    stripped += isMarker(html.slice(start + 4, end)) ? html.slice(from, start) : html.slice(from, next);
    from = next;
  }

  return stripped + html.slice(from);
}

/**
 * Renders a component on the server for a test, as `renderPage` renders the page of a request, and gives its HTML
 * without the script of the event contract (`contract: true` keeps it), the page and the warnings written meanwhile.
 *
 * Run it in a spec file of the `node` environment (`// @vitest-environment node`), where the components render with the
 * server DOM, as on the server: `xd test` installs it (`loadServerDom()`) in the spec files of a project rendering on the
 * server, and compiles their templates for the server there. Without `xd test`, call `loadServerDom()` of
 * `@xaendar/ssr/dom` in a `vi.hoisted` before importing the components.
 *
 * The warnings are the ones `console.warn` writes while it renders, still written. Fixtures rendered at the same time
 * (`Promise.all`) each collect every warning written while they render, the ones of the others too, nothing telling
 * which render wrote it: render them one after another to check the warnings of each. `console.warn` is put back once
 * the last one is over, whatever the order they end in, also when the rendering throws.
 *
 * @example
 * ```ts
 * // @vitest-environment node
 * const { html, markup } = await renderFixture(ProductCard, { productId: '42' }, { state: { 'product:42': product } });
 *
 * expect(markup()).toContain('<h2>Lamp</h2>');
 * await expect(html).toMatchFileSnapshot('product-card.ssr.html');
 * ```
 *
 * @template Component - The component to render.
 * @template Values - The types of the values of `providers`, in their order.
 * @param component - The class of the component, decorated with `@WebComponent`.
 * @param inputs - The inputs to set, by the name the templates bind them with: their alias, when they declare one.
 * @param options - The options of `renderPage` (URL, base, transfer state, nonce, signal), `contract`: whether the HTML
 *   keeps the script of the event contract, `false` by default, and `providers`: the providers of `@xaendar/di` replaced
 *   for the component and everything below it, as `createFixture` takes them, disposed of once the page is written.
 * @returns A promise resolving to the fixture: the HTML, the page and the warnings.
 * @throws As `renderPage`: when the component has no template compiled for the server, a required input is missing, or
 *   its code throws while it is rendered. When `providers` is given in a build for production, or while `@xaendar/di` is
 *   not loaded.
 */
export async function renderFixture<Component extends CustomElement, const Values extends readonly unknown[] = []>(component: Constructor<Component>, inputs?: RenderInputs<Component>, options?: RenderOptions & { readonly contract?: boolean, readonly providers?: _FixtureProvidersOption<Values> }): Promise<ServerFixture> {
  const { contract, providers: replaced, ...renderOptions } = options ?? {};
  const providers = _createFixtureProviders(replaced);
  const warnings = new Array<string>();
  const stop = collectWarnings(args => warnings.push(args.map(String).join(' ')));
  let page: RenderedPage;
  try {
    page = await renderInPageLocale(component, inputs, renderOptions, false, element => providers?.give(element));
  } finally {
    stop();
    providers?.dispose();
  }

  const script = contract ? undefined : _eventContractOf(page.html);
  const html = script === undefined ? page.html : page.html.replace(script, () => '');
  return { html, page, warnings, markup: () => stripMarkers(html) };
}
