import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Error encyclopedia" page.
 */
@WebComponent({
  selector: 'page-reference-errors',
  styleUrl: '../../page.css',
  templateUrl: './errors.xd.component.html'
})
export class ReferenceErrorsPage extends PageElement {}
