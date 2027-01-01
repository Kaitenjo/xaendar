import type { ContextCache } from '@xaendar/compiler';
import { describe, expect, it, vi } from 'vitest';
import type { ServerRenderFunction } from '../types/server-render-function.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadSignals();
  loadServerDom();
});

const core = await import('@xaendar/core');
const ssr = await import('@xaendar/ssr');
const { compileServer } = await import('@xaendar/ssr-compiler');
const { CustomElement } = core;
const { _defineServerRender, renderToString } = ssr;

/**
 * Compiles a template for the server and evaluates its code, the imports of the runtime helpers given as parameters.
 *
 * @param source - The template.
 * @returns The render function.
 */
async function compile(source: string): Promise<ServerRenderFunction> {
  const code = await compileServer(source, { signals: [], templateDir: '/', cache: {} as ContextCache });
  const helpers: Record<string, unknown> = Object.assign({}, core, ssr);
  return new Function(...Object.keys(helpers), `${code.split('\n').filter(line => !line.startsWith('import ')).join('\n')}\nreturn render;`)(...Object.values(helpers)) as ServerRenderFunction;
}

describe('renderToString, the ElementInternals of the components', () => {
  it('renders a component attaching its internals, whose role and states are not in the HTML', async () => {
    class Note extends CustomElement {
      private readonly _internals = this.attachInternals();

      public get label(): string | null {
        return this._internals.role;
      }

      public onInit(): void {
        this._internals.role = 'note';
        this._internals.states.add('ready');
      }
    }
    customElements.define('internals-note', Note);
    _defineServerRender(Note, await compile('<b>{ label }</b>'));

    const html = await renderToString(Note);
    expect(html).toContain('<internals-note>');
    expect(html.replaceAll('<!---->', '')).toContain('<b>note</b>');
  });
});
