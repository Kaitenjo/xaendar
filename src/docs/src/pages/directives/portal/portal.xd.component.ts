import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Portals and overlays" page.
 */
@WebComponent({
  selector: 'page-directives-portal',
  styleUrl: '../../page.css',
  templateUrl: './portal.xd.component.html'
})
export class DirectivesPortalPage extends PageElement {}
