import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Branching with @switch" page.
 */
@WebComponent({
  selector: 'page-templates-switch',
  styleUrl: '../../page.css',
  templateUrl: './switch.xd.component.html'
})
export class TemplatesSwitchPage extends PageElement {}
