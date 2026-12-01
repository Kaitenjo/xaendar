import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Dynamic templates" page.
 */
@WebComponent({
  selector: 'page-essentials-templates',
  styleUrl: '../../page.css',
  templateUrl: './templates.xd.component.html'
})
export class EssentialsTemplatesPage extends PageElement {}
