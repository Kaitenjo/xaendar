import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Lists with @for" page.
 */
@WebComponent({
  selector: 'page-templates-for',
  styleUrl: '../../page.css',
  templateUrl: './for.xd.component.html'
})
export class TemplatesForPage extends PageElement {}
