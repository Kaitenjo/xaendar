import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Security and CSP" page.
 */
@WebComponent({
  selector: 'page-components-security',
  styleUrl: '../../page.css',
  templateUrl: './security.xd.component.html'
})
export class ComponentsSecurityPage extends PageElement {}
