import { CustomElement, WebComponent } from '@xaendar/core';

/**
 * Nests components without end.
 */
@WebComponent({
  selector: 'nested-page',
  templateUrl: './nested-page.xd.component.html'
})
export class NestedPage extends CustomElement {}
