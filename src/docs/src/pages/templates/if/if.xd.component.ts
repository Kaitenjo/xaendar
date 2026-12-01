import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Conditionals with @if" page.
 */
@WebComponent({
  selector: 'page-templates-if',
  styleUrl: '../../page.css',
  templateUrl: './if.xd.component.html'
})
export class TemplatesIfPage extends PageElement {}
