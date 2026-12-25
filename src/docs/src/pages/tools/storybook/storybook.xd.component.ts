import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Storybook" page.
 */
@WebComponent({
  selector: 'page-tools-storybook',
  styleUrl: '../../page.css',
  templateUrl: './storybook.xd.component.html'
})
export class ToolsStorybookPage extends PageElement {}
