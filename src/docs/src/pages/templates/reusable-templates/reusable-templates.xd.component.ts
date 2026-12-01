import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Reusable templates" page.
 */
@WebComponent({
  selector: 'page-templates-reusable-templates',
  styleUrl: '../../page.css',
  templateUrl: './reusable-templates.xd.component.html'
})
export class TemplatesReusableTemplatesPage extends PageElement {}
