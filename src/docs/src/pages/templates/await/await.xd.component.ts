import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "@await" page.
 */
@WebComponent({
  selector: 'page-templates-await',
  styleUrl: '../../page.css',
  templateUrl: './await.xd.component.html'
})
export class TemplatesAwaitPage extends PageElement {}
