import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "ESLint" page.
 */
@WebComponent({
  selector: 'page-tools-eslint',
  styleUrl: '../../page.css',
  templateUrl: './eslint.xd.component.html'
})
export class ToolsEslintPage extends PageElement {}
