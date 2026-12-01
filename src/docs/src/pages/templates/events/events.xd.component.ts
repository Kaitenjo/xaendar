import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Event listeners" page.
 */
@WebComponent({
  selector: 'page-templates-events',
  styleUrl: '../../page.css',
  templateUrl: './events.xd.component.html'
})
export class TemplatesEventsPage extends PageElement {}
