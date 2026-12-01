import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Importing components" page.
 */
@WebComponent({
  selector: 'page-templates-imports',
  styleUrl: '../../page.css',
  templateUrl: './imports.xd.component.html'
})
export class TemplatesImportsPage extends PageElement {}
