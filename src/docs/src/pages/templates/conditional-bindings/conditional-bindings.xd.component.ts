import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Conditional bindings" page.
 */
@WebComponent({
  selector: 'page-templates-conditional-bindings',
  styleUrl: '../../page.css',
  templateUrl: './conditional-bindings.xd.component.html'
})
export class TemplatesConditionalBindingsPage extends PageElement {}
