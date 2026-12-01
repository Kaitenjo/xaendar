import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Creating components in code" page.
 */
@WebComponent({
  selector: 'page-components-dynamic-creation',
  styleUrl: '../../page.css',
  templateUrl: './dynamic-creation.xd.component.html'
})
export class ComponentsDynamicCreationPage extends PageElement {}
