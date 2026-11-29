import { CustomElement, WebComponent } from '@xaendar/core';

/**
 * Renders the badge of each version of the library under the same name: the global one, and the one of the scope.
 */
@WebComponent({
  selector: 'ex-two-versions',
  styleUrl: './two-versions.css',
  templateUrl: './two-versions.xd.component.html'
})
export class TwoVersionsComponent extends CustomElement { }
