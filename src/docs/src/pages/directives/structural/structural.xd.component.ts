import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Structural directives" page.
 */
@WebComponent({
  selector: 'page-directives-structural',
  styleUrl: '../../page.css',
  templateUrl: './structural.xd.component.html'
})
export class DirectivesStructuralPage extends PageElement {}
