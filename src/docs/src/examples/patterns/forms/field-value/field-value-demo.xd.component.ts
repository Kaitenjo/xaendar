import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/reactivity';

/**
 * A booking whose fields and signals hold the same values, beside a field bound by its attribute.
 */
@WebComponent({
  selector: 'ex-field-value-demo',
  styleUrl: './field-value-demo.css',
  templateUrl: './field-value-demo.xd.component.html'
})
export class FieldValueDemoComponent extends CustomElement {
  /**
   * The name, in the field bound by its attribute and in the one of the directive.
   */
  public readonly name = signal('Ada');
  /**
   * How many people come, `null` while the field holds no number.
   */
  public readonly people = signal<number | null>(2);
  /**
   * The room chosen.
   */
  public readonly room = signal<'large' | 'small'>('small');
  /**
   * The meal chosen, `null` before the first choice.
   */
  public readonly meal = signal<'dinner' | 'lunch' | null>(null);
  /**
   * The extras chosen.
   */
  public readonly extras = signal<readonly string[]>(['wifi']);
  /**
   * Whether the newsletter is wanted.
   */
  public readonly newsletter = signal(false);

  /**
   * Writes every signal, and with them the fields.
   */
  public fill(): void {
    this.name.set('Grace');
    this.people.set(4);
    this.room.set('large');
    this.meal.set('dinner');
    this.extras.set(['parking', 'wifi']);
    this.newsletter.set(true);
  }

  /**
   * Gives the signals as they are, to show them.
   *
   * @returns The values, as JSON.
   */
  public values(): string {
    return JSON.stringify({
      name: this.name(),
      people: this.people(),
      room: this.room(),
      meal: this.meal(),
      extras: this.extras(),
      newsletter: this.newsletter()
    });
  }
}
