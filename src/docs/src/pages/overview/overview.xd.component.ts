import { WebComponent } from '@xaendar/core';
import { PageElement } from '../page-element';

/**
 * The "What is Xaendar?" page.
 */
@WebComponent({
  selector: 'page-overview',
  styleUrl: '../page.css',
  templateUrl: './overview.xd.component.html'
})
export class OverviewPage extends PageElement {}
