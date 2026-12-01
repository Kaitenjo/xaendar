import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../../page-element';

/**
 * The "Browser-only rendering" page of server-side rendering.
 */
@WebComponent({
  selector: 'page-tools-ssr-client-only',
  styleUrl: '../../../page.css',
  templateUrl: './client-only.xd.component.html'
})
export class ToolsSsrClientOnlyPage extends PageElement {

}
