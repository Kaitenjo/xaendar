import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Long lists" page.
 */
@WebComponent({
  selector: 'page-directives-virtual-rows',
  styleUrl: '../../page.css',
  templateUrl: './virtual-rows.xd.component.html'
})
export class DirectivesVirtualRowsPage extends PageElement {}
