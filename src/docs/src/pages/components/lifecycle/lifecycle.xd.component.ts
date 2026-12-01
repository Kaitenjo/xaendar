import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Lifecycle" page.
 */
@WebComponent({
  selector: 'page-components-lifecycle',
  styleUrl: '../../page.css',
  templateUrl: './lifecycle.xd.component.html'
})
export class ComponentsLifecyclePage extends PageElement {}
