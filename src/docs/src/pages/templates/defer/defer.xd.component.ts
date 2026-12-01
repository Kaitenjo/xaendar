import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "@defer" page.
 */
@WebComponent({
  selector: 'page-templates-defer',
  styleUrl: '../../page.css',
  templateUrl: './defer.xd.component.html'
})
export class TemplatesDeferPage extends PageElement {}
