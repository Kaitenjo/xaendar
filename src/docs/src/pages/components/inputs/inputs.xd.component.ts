import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Inputs with @Property" page.
 */
@WebComponent({
  selector: 'page-components-inputs',
  styleUrl: '../../page.css',
  templateUrl: './inputs.xd.component.html'
})
export class ComponentsInputsPage extends PageElement {}
