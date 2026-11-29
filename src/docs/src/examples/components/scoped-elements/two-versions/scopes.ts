import { createScope } from '@xaendar/core';
import { LegacyBadgeComponent } from './legacy-badge.xd.component';
import { LegacyTintDirective } from './legacy-tint.directive';

/**
 * The old version of the library, used next to the current one under the same names.
 */
export const legacy = createScope('legacy', {
  directives: { tint: LegacyTintDirective },
  elements: { 'ex-scoped-badge': LegacyBadgeComponent }
});
