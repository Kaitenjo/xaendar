import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Signals overview" page.
 */
@WebComponent({
  selector: 'page-signals-overview',
  styleUrl: '../../page.css',
  templateUrl: './overview.xd.component.html'
})
export class SignalsOverviewPage extends PageElement {}
