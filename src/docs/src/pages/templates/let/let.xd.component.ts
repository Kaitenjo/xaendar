import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "@let" page.
 */
@WebComponent({
  selector: 'page-templates-let',
  styleUrl: '../../page.css',
  templateUrl: './let.xd.component.html'
})
export class TemplatesLetPage extends PageElement {}
