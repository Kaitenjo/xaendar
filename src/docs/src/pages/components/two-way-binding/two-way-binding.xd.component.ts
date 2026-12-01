import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Two-way binding with @Model" page.
 */
@WebComponent({
  selector: 'page-components-two-way-binding',
  styleUrl: '../../page.css',
  templateUrl: './two-way-binding.xd.component.html'
})
export class ComponentsTwoWayBindingPage extends PageElement {}
