import type { SourceFile } from '../../../../core/sources/source-files.utils';

/**
 * The snippet giving the event contract and the `<style>` elements the nonce of the response, shown by the page
 * tools/ssr/hydration and the API reference of ssr.
 */
export const CSP_NONCE: SourceFile = {
  name: 'entry-server.ts',
  lang: 'ts',
  code: `import type { RenderedPage } from '@xaendar/common';
import { randomBytes } from 'node:crypto';
// …

export async function render(url: string, request?: Request): Promise<RenderedPage> {
  if (!request) {
    // xd prerender, which makes no request: the policy of its pages is \`csp\` in xaendar.json
    return renderPage(AppRootComponent, undefined, { url });
  }

  // A new nonce for each response, the same one in the page and in the header
  const nonce = randomBytes(16).toString('base64');
  const page = await renderToStream(AppRootComponent, undefined, { url, request, nonce });
  const policy = \`script-src 'self' 'nonce-\${nonce}'; style-src 'self' 'nonce-\${nonce}'\`;
  return { ...page, headers: { ...page.headers, 'Content-Security-Policy': policy } };
}`
};

/**
 * The snippet of a component reading the clock of the user after the hydration, shown by the page tools/ssr/hydration.
 */
export const GREETING: SourceFile = {
  name: 'greeting.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/reactivity';

/**
 * Greets the user by the hour of their clock, with a branch of the template for the morning and one for the evening.
 */
@WebComponent({
  selector: 'app-greeting',
  templateUrl: './greeting.xd.component.html'
})
export class GreetingComponent extends CustomElement {
  /**
   * Whether it is morning: false on the server, which renders the same page for everyone. Read in onInit or in a
   * computed, the clock of the server could pick another branch than the browser, which would render it again.
   */
  public readonly morning = signal(false);

  public afterRender(): void {
    // An effect runs in the browser only, here once the nodes of the server are adopted: the @if then changes as usual
    this.effect(() => this.morning.set(new Date().getHours() < 12));
  }
}`
};
