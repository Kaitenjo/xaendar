import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Lists and CRUD" page.
 */
@WebComponent({
  selector: 'page-patterns-lists',
  styleUrl: '../../page.css',
  templateUrl: './lists.xd.component.html'
})
export class PatternsListsPage extends PageElement {}
