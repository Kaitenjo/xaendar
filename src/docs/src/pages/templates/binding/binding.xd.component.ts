import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Attribute and property binding" page.
 */
@WebComponent({
  selector: 'page-templates-binding',
  styleUrl: '../../page.css',
  templateUrl: './binding.xd.component.html'
})
export class TemplatesBindingPage extends PageElement {}
