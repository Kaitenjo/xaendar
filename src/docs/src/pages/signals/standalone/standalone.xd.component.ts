import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Signals without components" page.
 */
@WebComponent({
  selector: 'page-signals-standalone',
  styleUrl: '../../page.css',
  templateUrl: './standalone.xd.component.html'
})
export class SignalsStandalonePage extends PageElement {}
