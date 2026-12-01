import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Component outlet" page.
 */
@WebComponent({
  selector: 'page-directives-component-outlet',
  styleUrl: '../../page.css',
  templateUrl: './component-outlet.xd.component.html'
})
export class DirectivesComponentOutletPage extends PageElement {}
