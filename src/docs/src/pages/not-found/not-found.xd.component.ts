import { WebComponent } from '@xaendar/core';
import { PageElement } from '../page-element';

/**
 * The page shown for unknown paths.
 */
@WebComponent({
  selector: 'page-not-found',
  styleUrl: '../page.css',
  templateUrl: './not-found.xd.component.html'
})
export class NotFoundPage extends PageElement {}
