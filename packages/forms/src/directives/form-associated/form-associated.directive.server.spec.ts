import type { ContextCache } from '@xaendar/compiler';
import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadSignals();
  loadServerDom();
});

const core = await import('@xaendar/core');
const ssr = await import('@xaendar/ssr');
const { signal } = await import('@xaendar/reactivity');
const { FormAssociatedDirective } = await import('./form-associated.directive');
const { compileServer } = await import('@xaendar/ssr-compiler');
const { CustomElement, WebComponent, _enableHostDirectives } = core;
const { _defineServerRender, renderToString } = ssr;

// The components of this spec are not compiled by the plugin, which installs what applies their host directives
_enableHostDirectives();

/**
 * Compiles a template for the server and evaluates its code, the imports of the runtime helpers given as parameters.
 *
 * @param source - The template.
 * @returns The render function.
 */
async function compile(source: string): Promise<Parameters<typeof _defineServerRender>[1]> {
  const code = await compileServer(source, { signals: [], templateDir: '/', cache: {} as ContextCache });
  const helpers: Record<string, unknown> = Object.assign({}, core, ssr);
  return new Function(...Object.keys(helpers), `${code.split('\n').filter(line => !line.startsWith('import ')).join('\n')}\nreturn render;`)(...Object.values(helpers)) as Parameters<typeof _defineServerRender>[1];
}

describe('FormAssociatedDirective on the server', () => {
  it('renders a field of a form, whose directive gives it its internals', async () => {
    @WebComponent({ selector: 'internals-field', hostDirectives: [FormAssociatedDirective], templateUrl: './field.html' })
    class Field extends CustomElement {
      public readonly value = signal('a');

      public get control(): InstanceType<typeof FormAssociatedDirective> {
        return this.hostDirectives.get(FormAssociatedDirective)!;
      }

      public onInit(): void {
        this.control.setValue(this.value);
        this.control.internals!.role = 'group';
      }
    }
    _defineServerRender(Field, await compile('<i>{ control.internals.role } { control.internals.form === null } { control.willValidate() }</i>'));

    const html = await renderToString(Field);
    expect(html).toContain('<internals-field>');
    expect(html.replaceAll('<!---->', '')).toContain('<i>group true true</i>');
  });
});
