import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../../page-element';

/**
 * The "Static components" page of server-side rendering.
 */
@WebComponent({
  selector: 'page-tools-ssr-static-components',
  styleUrl: '../../../page.css',
  templateUrl: './static-components.xd.component.html'
})
export class ToolsSsrStaticComponentsPage extends PageElement {

}
