import { CustomDirective, Directive, HostAttribute } from '@xaendar/core';

/**
 * The directive of the old version of the library, which tints the badge it is applied to.
 */
@Directive({
  selector: 'exLegacyTint'
})
export class LegacyTintDirective extends CustomDirective<HTMLElement> {
  /**
   * Adds the class the badge is tinted by.
   */
  @HostAttribute('class.tinted')
  public readonly tinted = true;
}
