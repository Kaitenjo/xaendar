import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Inheritance" page.
 */
@WebComponent({
  selector: 'page-components-inheritance',
  styleUrl: '../../page.css',
  templateUrl: './inheritance.xd.component.html'
})
export class ComponentsInheritancePage extends PageElement {}
