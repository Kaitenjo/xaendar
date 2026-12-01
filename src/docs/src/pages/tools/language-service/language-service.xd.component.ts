import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Language service and VS Code" page.
 */
@WebComponent({
  selector: 'page-tools-language-service',
  styleUrl: '../../page.css',
  templateUrl: './language-service.xd.component.html'
})
export class ToolsLanguageServicePage extends PageElement {}
