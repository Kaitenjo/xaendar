import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Signal options" page.
 */
@WebComponent({
  selector: 'page-signals-options',
  styleUrl: '../../page.css',
  templateUrl: './options.xd.component.html'
})
export class SignalsOptionsPage extends PageElement {}
