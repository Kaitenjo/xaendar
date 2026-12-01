import { WebComponent } from '@xaendar/core';
import { PageElement } from '../page-element';

/**
 * The home page.
 */
@WebComponent({
  selector: 'page-home',
  styleUrl: '../page.css',
  templateUrl: './home.xd.component.html'
})
export class HomePage extends PageElement {}
