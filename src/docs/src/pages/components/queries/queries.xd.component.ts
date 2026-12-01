import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "View queries" page.
 */
@WebComponent({
  selector: 'page-components-queries',
  styleUrl: '../../page.css',
  templateUrl: './queries.xd.component.html'
})
export class ComponentsQueriesPage extends PageElement {}
