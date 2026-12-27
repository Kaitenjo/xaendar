import { CustomElement, HostListener, WebComponent } from '@xaendar/core';
import type { OptionComponent } from '../option/option.xd.component';

/** A group of options, of which one is chosen. */
@WebComponent({
  selector: 'ui-group',
  styleUrl: './group.xd.component.css',
  templateUrl: './group.xd.component.html'
})
export class GroupComponent extends CustomElement {
  /** @internal */
  @HostListener('selectedChange')
  public choose(event: globalThis.Event): void {
    const chosen = event.target as OptionComponent;
    if (chosen.selected()) {
      this.querySelectorAll<OptionComponent>('ui-option').forEach(option => option !== chosen && option.selected.set(false));
    }
  }
}
