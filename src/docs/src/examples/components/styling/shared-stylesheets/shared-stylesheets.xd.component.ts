import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/core/signals';

/**
 * Renders two components listing the same base stylesheet, and tells whether they adopted the same object.
 */
@WebComponent({
  selector: 'ex-shared-stylesheets',
  styleUrl: './shared-stylesheets.css',
  templateUrl: './shared-stylesheets.xd.component.html'
})
export class SharedStylesheetsComponent extends CustomElement {
  /**
   * What the two shadow roots adopted.
   */
  public readonly report = signal('');

  /**
   * Compares the stylesheets of the two components, which the template always renders.
   */
  public afterRender(): void {
    const note = this.shadowRoot!.querySelector('ex-note')!.shadowRoot!.adoptedStyleSheets;
    const tag = this.shadowRoot!.querySelector('ex-tag')!.shadowRoot!.adoptedStyleSheets;
    this.report.set(`note: ${note.length} stylesheets, tag: ${tag.length}; same base.css object: ${note[0] === tag[0]}`);
  }
}
