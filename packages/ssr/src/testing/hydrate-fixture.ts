import { _removeNode, type CustomElement } from '@xaendar/core';
import { _createFixtureProviders, _registerFixture, whenStable, type _FixtureProvidersOption } from '@xaendar/core/testing';
import { membersOf } from '@xaendar/internals/dom';
import type { Constructor } from '@xaendar/types';
import type { HydrationFixture } from '../types/hydration-fixture.type';
import type { HydrationMismatch } from '../types/hydration-mismatch.type';
import type { HydrationReport } from '../types/hydration-report.type';
import type { RenderInputs } from '../types/render-inputs.type';
import type { RenderOptions } from '../types/render-options.type';
import { renderInPageLocale } from '../utils/page-rendering/page-rendering.util';
import { prepareServerHtml } from './load-server-html';
import { observeHydration } from './observe-hydration';

/**
 * Renders a component on the server, then hydrates its HTML in the document of the test, as a browser loading the page
 * does (see {@link hydrateHtml}), and fails when the browser renders anything other than the server did: by default
 * (`mismatches: 'throw'`) it rejects with one error listing every difference, a warning of the hydration, a text or an
 * attribute the browser silently wrote again, a node it created or removed, and every error reported meanwhile; with
 * `mismatches: 'report'` it resolves all the same, and `report` of the fixture lists them.
 *
 * Both renders run in the spec file, in the DOM of the test (happy-dom, or a browser): the class of the component holds
 * the render of the browser and the one of the server, which `xd test` compiles in the spec files of a project rendering
 * on the server. The page is rendered in a document of its own (the providers of `@xaendar/di` its components inject
 * are not the ones the hydration finds, which come from the root of the document of the test, as in a browser):
 * `providers` replaces them on both sides, each side creating its own values, as the server and a browser do.
 *
 * Only the hydration at load is observed: a component or a `@hydrate` waiting for a trigger is left as the server
 * rendered it, and the events recorded before the hydration are not replayed. A `@client`, or a `@defer` whose trigger
 * fires meanwhile (`idle`), replacing the `@placeholder` of the server with its content is no difference: what the
 * browser writes in an adopted `@placeholder` before it goes, and the warnings of one it renders otherwise, are.
 *
 * Fixtures hydrated at the same time (`Promise.all`) each get the warnings of all, nothing telling which hydration
 * wrote them, so that a difference in one fails the others too: hydrate them one after another to check each one. The
 * error of a microtask goes to the fixtures hydrating when it was queued (see `observeHydration`).
 *
 * @example
 * ```ts
 * afterEach(() => destroyFixtures());
 *
 * it('hydrates without differences', async () => {
 *   const fixture = await hydrateFixture(ProductCard, { productId: '42' }, { state: { 'product:42': product } });
 *
 *   fixture.query('button')!.click();
 *   await fixture.whenStable();
 *   expect(fixture.query('output')!.textContent).toBe('1');
 * });
 * ```
 *
 * @template Component - The component.
 * @template Values - The types of the values of `providers`, in their order.
 * @param component - The class of the component, decorated with `@WebComponent`.
 * @param inputs - The inputs to set, by the name the templates bind them with: their alias, when they declare one.
 * @param options - The options of `renderPage` (URL, base, transfer state, nonce, signal), `mismatches`: whether a
 *   difference rejects (`'throw'`, the default) or is only reported (`'report'`), and `providers`: the providers of
 *   `@xaendar/di` replaced for the component and everything below it, as `createFixture` takes them.
 * @returns A promise resolving to the fixture of the component hydrated, which `destroyFixtures` destroys too.
 * @throws As `renderPage`; with `mismatches: 'throw'`, when the hydration differs from the HTML of the server or an error
 *   is reported meanwhile, the component destroyed first. When `providers` is given in a build for production, or while
 *   `@xaendar/di` is not loaded.
 */
export async function hydrateFixture<Component extends CustomElement, const Values extends readonly unknown[] = []>(component: Constructor<Component>, inputs?: RenderInputs<Component>, options?: RenderOptions & { readonly mismatches?: 'throw' | 'report', readonly providers?: _FixtureProvidersOption<Values> }): Promise<HydrationFixture<Component>> {
  const { mismatches, providers, ...renderOptions } = options ?? {};
  const onServer = _createFixtureProviders(providers);
  let html: string;
  try {
    ({ html } = await renderInPageLocale(component, inputs, renderOptions, false, element => onServer?.give(element)));
  } finally {
    onServer?.dispose();
  }

  const inBrowser = _createFixtureProviders(providers);
  try {
    return await hydrate<Component>(html, { mismatches }, inBrowser);
  } catch (error) {
    inBrowser?.dispose();
    throw error;
  }
}

/**
 * Hydrates HTML rendered on the server in the document of the test, as a browser loading the page does, and fails when
 * the browser renders anything other than the server did (see {@link hydrateFixture}): HTML rendered elsewhere, such
 * as a snapshot a spec file of the `node` environment wrote with `renderFixture`, imported with `?raw`.
 *
 * The HTML is parsed without upgrading its custom elements, its declarative shadow roots attached (see
 * `loadServerHtml`), then inserted into the target, the scripts of the transfer state first: each component defined
 * hydrates as it is inserted. The fixture resolves once its updates and its resources settled (`whenStable`). Its
 * `destroy`, or `destroyFixtures`, destroys the components, as the framework removing them, and removes what was
 * inserted, the target given staying.
 *
 * Fixtures hydrated at the same time (`Promise.all`) each get the warnings of all, nothing telling which hydration
 * wrote them, so that a difference in one fails the others too: hydrate them one after another to check each one. The
 * error of a microtask goes to the fixtures hydrating when it was queued (see `observeHydration`).
 *
 * @example
 * ```ts
 * import html from './product-card.ssr.html?raw';
 *
 * it('hydrates the HTML of the server', async () => {
 *   const fixture = await hydrateHtml<ProductCard>(html);
 *   expect(fixture.element.productId()).toBe('42');
 * });
 * ```
 *
 * @template Component - The component of the root of the HTML.
 * @param html - The HTML, as `renderPage` or `renderToString` writes it.
 * @param options - `mismatches`: whether a difference rejects (`'throw'`, the default) or is only reported (`'report'`);
 *   `target`: the element to append the HTML to, else a `<div>` appended to `document.body`, removed with the fixture.
 * @returns A promise resolving to the fixture of the component hydrated, which `destroyFixtures` destroys too.
 * @throws When the HTML holds no element to hydrate, or its root is not defined; with `mismatches: 'throw'`, when the
 *   hydration differs from the HTML or an error is reported meanwhile, the component destroyed first.
 */
export async function hydrateHtml<Component extends CustomElement = CustomElement>(html: string, options?: { readonly mismatches?: 'throw' | 'report', readonly target?: Element }): Promise<HydrationFixture<Component>> {
  return hydrate<Component>(html, options, undefined);
}

/**
 * Hydrates HTML rendered on the server (see {@link hydrateHtml}), the providers of a test given to its component.
 *
 * @template Component - The component of the root of the HTML.
 * @param html - The HTML.
 * @param options - The options of {@link hydrateHtml}.
 * @param providers - The providers, disposed of as the fixture is destroyed; `undefined` for none.
 * @returns A promise resolving to the fixture.
 * @throws As {@link hydrateHtml}.
 */
async function hydrate<Component extends CustomElement>(html: string, options: { readonly mismatches?: 'throw' | 'report', readonly target?: Element } | undefined, providers: ReturnType<typeof _createFixtureProviders>): Promise<HydrationFixture<Component>> {
  const target = options?.target;
  const { root, nodes, html: serverHtml } = prepareServerHtml(html);
  // Not defined, it would stay as the server rendered it, with no difference to tell
  const name = root.getAttribute('is') ?? root.localName;
  if (!customElements.get(name)) {
    throw new Error(`<${name}> is not defined, so nothing would hydrate it: import the class of its component in the spec, as a value`);
  }

  providers?.give(root);
  const container = target ?? document.body.appendChild(document.createElement('div'));
  const stop = observeHydration(root);
  // happy-dom throws to the code inserting an element the error of its constructor
  const thrown = new Array<unknown>();
  try {
    container.append(...nodes);
  } catch (error) {
    thrown.push(error);
  }

  let observed: HydrationReport;
  try {
    await whenStable();
  } finally {
    observed = stop();
  }

  const fixture = _registerFixture(root as Component, () => {
    try {
      // Destroyed, as the framework removes its nodes, never suspended
      if (root.parentNode) {
        _removeNode(root.parentNode, root);
      }
    } finally {
      for (let i = 0; i < nodes.length; i++) {
        (nodes[i] as ChildNode).remove();
      }

      if (!target) {
        container.remove();
      }

      providers?.dispose();
    }
  });

  const report: HydrationReport = { mismatches: observed.mismatches, errors: [...thrown, ...observed.errors] };
  const { mismatches, errors } = report;
  if (options?.mismatches !== 'report' && (mismatches.length || errors.length)) {
    fixture.destroy();
    throw new Error(describeReport(root, mismatches, errors), errors.length ? { cause: errors[0] } : undefined);
  }

  return Object.assign(fixture, { serverHtml, report });
}

/**
 * Describes a node as the messages name it: an element by its tag, a text by its value, a comment as written.
 *
 * @param node - The node.
 * @returns The description.
 */
function describeNode(node: Node): string {
  switch (node.nodeType) {
    case Node.ELEMENT_NODE:
      return `<${membersOf(node as Element).localName}>`;
    case Node.COMMENT_NODE:
      return `<!--${(node as Comment).data}-->`;
    default:
      return JSON.stringify(node.textContent);
  }
}

/**
 * Describes where a node is: the element holding it, in the shadow root of a component, or the shadow root itself.
 *
 * @param parent - The node holding it.
 * @returns The description.
 */
function describePlace(parent: Node): string {
  const root = membersOf(parent).getRootNode();
  if (!(root instanceof ShadowRoot)) {
    return describeNode(parent);
  }

  const shadowRoot = `the shadow root of <${root.host.localName}>`;
  return parent === root ? shadowRoot : `${describeNode(parent)} in ${shadowRoot}`;
}

/**
 * Describes a difference of a hydration, on one line.
 *
 * @param mismatch - The difference.
 * @returns The description.
 */
function describeMismatch(mismatch: HydrationMismatch): string {
  switch (mismatch.kind) {
    case 'warning':
      return mismatch.message;
    case 'text':
      return `the text ${JSON.stringify(mismatch.server)} of the server written as ${JSON.stringify(mismatch.browser)} in ${describePlace(mismatch.node.parentNode!)}`;
    case 'attribute':
      return `the attribute ${mismatch.name} of ${describePlace(mismatch.element)}: ${JSON.stringify(mismatch.server)} on the server, ${JSON.stringify(mismatch.browser)} in the browser`;
    default:
      return `${describeNode(mismatch.node)} ${mismatch.kind} in ${describePlace(mismatch.parent)}`;
  }
}

/**
 * Describes the differences and the errors of a hydration, one per line.
 *
 * @param root - The element of the root hydrated.
 * @param mismatches - The differences.
 * @param errors - The errors.
 * @returns The message.
 */
function describeReport(root: Element, mismatches: readonly HydrationMismatch[], errors: readonly unknown[]): string {
  const lines = [
    ...mismatches.map(mismatch => `- ${describeMismatch(mismatch)}`),
    ...errors.map(error => `- error: ${error instanceof Error ? error.message : String(error)}`)
  ];
  return `<${root.localName}> hydrated other than the server rendered it:\n${lines.join('\n')}\nGive { mismatches: 'report' } to read them in the report of the fixture.`;
}
