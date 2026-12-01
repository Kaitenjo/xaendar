import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Directives overview" page.
 */
@WebComponent({
  selector: 'page-directives-overview',
  styleUrl: '../../page.css',
  templateUrl: './overview.xd.component.html'
})
export class DirectivesOverviewPage extends PageElement {}
