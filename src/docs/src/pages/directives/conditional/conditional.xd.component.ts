import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Conditional directives" page.
 */
@WebComponent({
  selector: 'page-directives-conditional',
  styleUrl: '../../page.css',
  templateUrl: './conditional.xd.component.html'
})
export class DirectivesConditionalPage extends PageElement {}
