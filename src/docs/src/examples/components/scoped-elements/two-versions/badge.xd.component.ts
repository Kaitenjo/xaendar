import { CustomElement, WebComponent } from '@xaendar/core';

/**
 * The badge of the current version of a library, defined globally as `<ex-scoped-badge>`.
 */
@WebComponent({
  selector: 'ex-scoped-badge',
  styleUrl: './badge.css',
  templateUrl: './badge.xd.component.html'
})
export class BadgeComponent extends CustomElement { }
