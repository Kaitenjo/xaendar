import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Using DOM APIs" page.
 */
@WebComponent({
  selector: 'page-components-dom-apis',
  styleUrl: '../../page.css',
  templateUrl: './dom-apis.xd.component.html'
})
export class ComponentsDomApisPage extends PageElement {}
