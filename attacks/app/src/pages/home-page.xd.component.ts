import { CustomElement, WebComponent } from '@xaendar/core';

/**
 * The page of every URL no route takes, with links relative to it.
 */
@WebComponent({
  selector: 'home-page',
  templateUrl: './home-page.xd.component.html'
})
export class HomePage extends CustomElement {}
