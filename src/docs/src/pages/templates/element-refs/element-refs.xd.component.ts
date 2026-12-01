import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Element refs" page.
 */
@WebComponent({
  selector: 'page-templates-element-refs',
  styleUrl: '../../page.css',
  templateUrl: './element-refs.xd.component.html'
})
export class TemplatesElementRefsPage extends PageElement {}
