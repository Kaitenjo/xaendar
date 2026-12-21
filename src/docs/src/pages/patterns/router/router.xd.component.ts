import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Router" page.
 */
@WebComponent({
  selector: 'page-patterns-router',
  styleUrl: '../../page.css',
  templateUrl: './router.xd.component.html'
})
export class PatternsRouterPage extends PageElement {}
