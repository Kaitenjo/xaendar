import { CustomElement, Property, WebComponent, type InputSignal } from '@xaendar/core';

/** A user, whose first render needs its inputs. */
@WebComponent({
  selector: 'ui-user',
  styleUrl: './user.xd.component.css',
  templateUrl: './user.xd.component.html'
})
export class UserComponent extends CustomElement {
  /** The user. */
  @Property.required()
  public accessor user!: InputSignal<{ name: string, roles: string[] }>;

  /** The team of the user. */
  @Property('none')
  public accessor team!: InputSignal<string>;

  /** @internal */
  public startedWith = '';

  /** @internal */
  public destroyed = false;

  public onInit(): void {
    this.startedWith = `${this.user().name} of ${this.team()}`;
  }

  public onDestroy(): void {
    this.destroyed = true;
  }
}
