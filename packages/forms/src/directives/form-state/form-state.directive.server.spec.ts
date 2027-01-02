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
const { FormStateDirective } = await import('./form-state.directive');
const { CustomElement, WebComponent } = core;
const { _defineServerRender, renderToString } = ssr;
const { compileServer } = await import('@xaendar/ssr-compiler');

describe('FormStateDirective on the server', () => {
  it('leaves the validation to the browser until the hydration, the submission being held for it', async () => {
    @WebComponent({ selector: 'state-form', templateUrl: './form.html' })
    class Form extends CustomElement {}
    const code = await compileServer('@import { FormStateDirective } from \'@xaendar/forms\'\n<form @@formState></form>', {
      signals: [],
      templateDir: '/',
      cache: { getImport: () => Promise.resolve({ type: 'directive', className: 'FormStateDirective', selector: 'formState', modulePath: '@xaendar/forms', properties: new Map(), events: new Map() }) } as unknown as ContextCache
    });
    const helpers: Record<string, unknown> = { ...core, ...ssr, FormStateDirective };
    _defineServerRender(Form, new Function(...Object.keys(helpers), `${code.split('\n').filter(line => !line.startsWith('import ')).join('\n')}\nreturn render;`)(...Object.values(helpers)) as Parameters<typeof _defineServerRender>[1]);

    const html = await renderToString(Form);
    expect(html).toContain('<form data-xd-submit="">');
  });
});
