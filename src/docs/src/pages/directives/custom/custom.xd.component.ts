import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Custom directives" page.
 */
@WebComponent({
  selector: 'page-directives-custom',
  styleUrl: '../../page.css',
  templateUrl: './custom.xd.component.html'
})
export class DirectivesCustomPage extends PageElement {}
