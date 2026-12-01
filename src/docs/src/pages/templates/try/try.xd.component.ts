import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "@try and @catch" page.
 */
@WebComponent({
  selector: 'page-templates-try',
  styleUrl: '../../page.css',
  templateUrl: './try.xd.component.html'
})
export class TemplatesTryPage extends PageElement {}
