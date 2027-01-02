import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Accessibility" page.
 */
@WebComponent({
  selector: 'page-templates-accessibility',
  styleUrl: '../../page.css',
  templateUrl: './accessibility.xd.component.html'
})
export class TemplatesAccessibilityPage extends PageElement {}
