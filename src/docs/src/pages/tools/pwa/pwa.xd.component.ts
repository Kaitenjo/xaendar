import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Offline and installable" page.
 */
@WebComponent({
  selector: 'page-tools-pwa',
  styleUrl: '../../page.css',
  templateUrl: './pwa.xd.component.html'
})
export class ToolsPwaPage extends PageElement {}
