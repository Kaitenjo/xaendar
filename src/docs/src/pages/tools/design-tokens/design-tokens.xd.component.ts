import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Design tokens" page.
 */
@WebComponent({
  selector: 'page-tools-design-tokens',
  styleUrl: '../../page.css',
  templateUrl: './design-tokens.xd.component.html'
})
export class ToolsDesignTokensPage extends PageElement {}
