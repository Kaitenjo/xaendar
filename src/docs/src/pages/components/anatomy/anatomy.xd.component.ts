import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Anatomy of a component" page.
 */
@WebComponent({
  selector: 'page-components-anatomy',
  styleUrl: '../../page.css',
  templateUrl: './anatomy.xd.component.html'
})
export class ComponentsAnatomyPage extends PageElement {}
