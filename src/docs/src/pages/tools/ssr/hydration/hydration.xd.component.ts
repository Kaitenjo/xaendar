import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../../page-element';

/**
 * The "Hydration" page of server-side rendering.
 */
@WebComponent({
  selector: 'page-tools-ssr-hydration',
  styleUrl: '../../../page.css',
  templateUrl: './hydration.xd.component.html'
})
export class ToolsSsrHydrationPage extends PageElement {

}
