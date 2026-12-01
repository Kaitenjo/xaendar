import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Styling" page.
 */
@WebComponent({
  selector: 'page-components-styling',
  styleUrl: '../../page.css',
  templateUrl: './styling.xd.component.html'
})
export class ComponentsStylingPage extends PageElement {}
