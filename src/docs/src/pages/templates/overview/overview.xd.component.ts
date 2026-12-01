import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Template syntax" page.
 */
@WebComponent({
  selector: 'page-templates-overview',
  styleUrl: '../../page.css',
  templateUrl: './overview.xd.component.html'
})
export class TemplatesOverviewPage extends PageElement {}
