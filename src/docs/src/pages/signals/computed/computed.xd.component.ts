import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Computed signals" page.
 */
@WebComponent({
  selector: 'page-signals-computed',
  styleUrl: '../../page.css',
  templateUrl: './computed.xd.component.html'
})
export class SignalsComputedPage extends PageElement {}
