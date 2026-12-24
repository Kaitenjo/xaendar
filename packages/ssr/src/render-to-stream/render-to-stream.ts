import type { RenderedPage } from '@xaendar/common';
import type { CustomElement } from '@xaendar/core';
import type { Constructor } from '@xaendar/types';
import type { RenderInputs } from '../types/render-inputs.type';
import type { RenderOptions } from '../types/render-options.type';
import { renderInPageLocale } from '../utils/page-rendering/page-rendering.util';

/**
 * Renders a page on the server as `renderPage` does, without waiting for the resources declared with `stream` (see
 * `resource()` of `@xaendar/core/signals`): the promise resolves as soon as the rest of the page is written, with the
 * `@loading` of each `@await` listing one of them, and `stream` of the page gives the content of these blocks as it is
 * ready, whatever the order. The browser puts each part in its place as it reads it, before any script of the application
 * runs, and a component already hydrated adopts it. `streamPageTemplate` of `@xaendar/common` writes the page and its
 * stream into the template of the application.
 *
 * The status, the headers, the title and the head are the ones the page has once the promise resolves: what a resource of
 * the stream finds cannot change them. A page streaming nothing has no `stream`, and it is the one `renderPage` renders.
 * Render with `renderPage` what reads the page once, such as a prerendering or a crawler: it then waits for every resource.
 *
 * A part whose content throws is written on the console, its place keeping the `@loading`, which the browser replaces by
 * itself. The page lives as long as its stream: read it to its end, or cancel it (`stream.cancel()`) when the client
 * leaves, which aborts what its resources still load.
 *
 * @example
 * ```ts
 * readonly reviews = resource(() => this.productId(), ({ params, abortSignal }) => fetchReviews(params, abortSignal), {
 *   owner: this,
 *   key: id => `reviews:${id}`,
 *   stream: true
 * });
 * ```
 *
 * @example
 * ```ts
 * const page = await renderToStream(ProductPageComponent, { productId: '42' }, { url, request });
 * await pipeline(Readable.fromWeb(streamPageTemplate(template, '<!--xd-ssr-->', page)), response);
 * ```
 *
 * @param component - The class of the component, decorated with `@WebComponent`.
 * @param inputs - The inputs to set, by the name the templates bind them with: their alias, when they declare one.
 * @param options - As `renderPage`. Once the promise resolved, `signal` aborting ends the stream: what it did not
 *   send, the browser loads.
 * @returns A promise resolving to the page, its `html` the first part and its `stream` the others, if any.
 * @throws As `renderPage`.
 */
export async function renderToStream<Component extends CustomElement>(component: Constructor<Component>, inputs?: RenderInputs<Component>, options?: RenderOptions): Promise<RenderedPage> {
  return renderInPageLocale(component, inputs, options, true);
}
