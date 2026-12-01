import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Expression syntax" page.
 */
@WebComponent({
  selector: 'page-templates-expressions',
  styleUrl: '../../page.css',
  templateUrl: './expressions.xd.component.html'
})
export class TemplatesExpressionsPage extends PageElement {}
