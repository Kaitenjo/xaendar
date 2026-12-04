import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/core/signals';

/**
 * HTML inside a foreignObject: the elements are created in the HTML namespace.
 */
@WebComponent({
  selector: 'ex-foreign-object',
  styleUrl: './foreign-object.css',
  templateUrl: './foreign-object.xd.component.html'
})
export class ForeignObjectComponent extends CustomElement {
  /**
   * The namespace the paragraph was created in.
   */
  public readonly namespace = signal('not found yet');

  /**
   * Reads the paragraph inside the foreignObject, which the template always renders.
   */
  public afterRender(): void {
    this.namespace.set(this.shadowRoot!.querySelector('foreignObject p')!.namespaceURI!);
  }
}
