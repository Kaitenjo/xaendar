import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { resource } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';

/**
 * Writes a text of the URL in a part of the page the server sends later.
 */
@WebComponent({
  selector: 'stream-page',
  templateUrl: './stream-page.xd.component.html'
})
export class StreamPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * The late part: its text, after `ms` milliseconds, with five million characters more for `big` and an error holding
   * markup for `fail`.
   */
  public readonly answer = resource(() => ({ text: this.router.query()['q'] ?? '', ms: Number(this.router.query()['ms'] ?? 30) }), async ({ params }) => {
    await new Promise(resolve => setTimeout(resolve, params.ms));
    if (params.text === 'fail') {
      throw new Error('</script><img src=x onerror=pwn()>');
    }

    return { text: params.text, filler: params.text === 'big' ? 'x'.repeat(5_000_000) : '' };
  }, {
    owner: this,
    key: ({ text }) => `part-${text}`,
    stream: true
  });
}
