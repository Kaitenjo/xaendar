import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Host bindings" page.
 */
@WebComponent({
  selector: 'page-components-host-bindings',
  styleUrl: '../../page.css',
  templateUrl: './host-bindings.xd.component.html'
})
export class ComponentsHostBindingsPage extends PageElement {}
