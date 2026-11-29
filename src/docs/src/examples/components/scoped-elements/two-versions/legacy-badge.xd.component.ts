import { CustomElement, WebComponent } from '@xaendar/core';

/**
 * The badge of the old version of the library: with two real libraries its selector would be `ex-scoped-badge` too,
 * which the build of one project refuses, so it declares one of its own, and the scope gives it the shared name.
 */
@WebComponent({
  selector: 'ex-legacy-badge',
  styleUrl: './legacy-badge.css',
  templateUrl: './legacy-badge.xd.component.html'
})
export class LegacyBadgeComponent extends CustomElement { }
