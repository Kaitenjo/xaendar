import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Advanced: Signal.subtle" page.
 */
@WebComponent({
  selector: 'page-signals-advanced',
  styleUrl: '../../page.css',
  templateUrl: './advanced.xd.component.html'
})
export class SignalsAdvancedPage extends PageElement {}
