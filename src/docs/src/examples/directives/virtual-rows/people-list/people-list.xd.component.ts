import { CustomElement, WebComponent } from '@xaendar/core';
import { virtualRows } from '@xaendar/directives';
import { signal } from '@xaendar/reactivity';

/**
 * A list of a hundred thousand people, whose rows are rendered only while they are in view.
 */
@WebComponent({
  selector: 'ex-people-list',
  styleUrl: './people-list.css',
  templateUrl: './people-list.xd.component.html'
})
export class PeopleListComponent extends CustomElement {
  /**
   * The people.
   */
  public readonly people = signal(Array.from({ length: 100_000 }, (_, index) => ({ id: index + 1, name: `Person ${index + 1}` })));

  /**
   * The people in view: each row is 36 pixels high, as the stylesheet says.
   */
  public readonly rows = virtualRows(() => this.people(), { size: 36 });

  /**
   * Scrolls to the person whose number is written.
   *
   * @param event - The submission of the form.
   */
  public goTo(event: SubmitEvent): void {
    event.preventDefault();
    const { position } = (event.target as HTMLFormElement).elements as HTMLFormControlsCollection & { position: HTMLInputElement };
    this.rows.scrollTo(position.valueAsNumber - 1);
  }
}
