import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Content queries" page.
 */
@WebComponent({
  selector: 'page-components-content-queries',
  styleUrl: '../../page.css',
  templateUrl: './content-queries.xd.component.html'
})
export class ComponentsContentQueriesPage extends PageElement {}
