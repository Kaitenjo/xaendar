import { CustomElement, WebComponent } from '@xaendar/core';

/**
 * The root of the application the attacks run against.
 */
@WebComponent({
  selector: 'target-root',
  templateUrl: './target-root.xd.component.html'
})
export class TargetRootComponent extends CustomElement {}
