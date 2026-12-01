import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Styles" page.
 */
@WebComponent({
  selector: 'page-directives-style',
  styleUrl: '../../page.css',
  templateUrl: './style.xd.component.html'
})
export class DirectivesStylePage extends PageElement {}
