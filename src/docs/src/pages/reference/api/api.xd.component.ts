import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "API reference" page.
 */
@WebComponent({
  selector: 'page-reference-api',
  styleUrl: '../../page.css',
  templateUrl: './api.xd.component.html'
})
export class ReferenceApiPage extends PageElement {}
