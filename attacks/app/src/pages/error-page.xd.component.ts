import { CustomElement, WebComponent } from '@xaendar/core';

/**
 * Shown in place of a page whose guard failed.
 */
@WebComponent({
  selector: 'error-page',
  templateUrl: './error-page.xd.component.html'
})
export class ErrorPage extends CustomElement {}
