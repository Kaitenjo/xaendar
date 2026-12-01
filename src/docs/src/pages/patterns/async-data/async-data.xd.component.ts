import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Async data" page.
 */
@WebComponent({
  selector: 'page-patterns-async-data',
  styleUrl: '../../page.css',
  templateUrl: './async-data.xd.component.html'
})
export class PatternsAsyncDataPage extends PageElement {}
