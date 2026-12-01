import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "CLI" page.
 */
@WebComponent({
  selector: 'page-tools-cli',
  styleUrl: '../../page.css',
  templateUrl: './cli.xd.component.html'
})
export class ToolsCliPage extends PageElement {}
