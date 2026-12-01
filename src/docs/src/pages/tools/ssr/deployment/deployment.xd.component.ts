import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../../page-element';

/**
 * The "Build and deployment" page of server-side rendering.
 */
@WebComponent({
  selector: 'page-tools-ssr-deployment',
  styleUrl: '../../../page.css',
  templateUrl: './deployment.xd.component.html'
})
export class ToolsSsrDeploymentPage extends PageElement {

}
