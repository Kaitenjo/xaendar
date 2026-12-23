import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Devtools" page.
 */
@WebComponent({
  selector: 'page-tools-devtools',
  styleUrl: '../../page.css',
  templateUrl: './devtools.xd.component.html'
})
export class ToolsDevtoolsPage extends PageElement {}
