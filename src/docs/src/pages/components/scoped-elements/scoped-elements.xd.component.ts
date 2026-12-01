import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Scoped elements" page.
 */
@WebComponent({
  selector: 'page-components-scoped-elements',
  styleUrl: '../../page.css',
  templateUrl: './scoped-elements.xd.component.html'
})
export class ComponentsScopedElementsPage extends PageElement {}
