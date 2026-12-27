import { Component, computed, signal, viewChild } from '@angular/core';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { UiCard, UiGroup, UiInput, UiList, UiOption, UiRating, UiSwitch, UiUser } from '@acme/ui/angular';

/**
 * Uses every kind of binding of the wrappers: inputs, events, `[(value)]`, `ngModel`, `formControl` and the element.
 */
@Component({
  selector: 'app-root',
  imports: [FormsModule, ReactiveFormsModule, UiCard, UiGroup, UiInput, UiList, UiOption, UiRating, UiSwitch, UiUser],
  template: `
    <ui-card [heading]="'Hi ' + name()" tone="danger" closable (closed)="closed.set($event.detail)">
      <p>Hello {{ name() }}</p>
      <b slot="footer">Footer</b>
    </ui-card>
    <ui-input id="model" [(value)]="name" (valueChange)="changes.set(changes() + 1)" />
    <ui-input id="form" [(ngModel)]="email" />
    <ui-input id="control" [formControl]="control" />
    <ui-rating id="rating" [formControl]="rating" name="rating" />
    <ui-input id="step" [formControl]="saving() ? next : previous" />
    <ui-input id="previous" [formControl]="previous" />
    <ui-rating id="saving" [disabled]="saving()" />
    <ui-switch [(ngModel)]="on" />
    <ui-list [items]="['a', 'b']" (itemPicked)="picked.set($event.detail)" />
    <ui-group>
      <ui-option [(selected)]="first">First</ui-option>
      <ui-option [(selected)]="second">Second</ui-option>
    </ui-group>
    @if (user(); as user) {
      <ui-user [user]="user" [team]="team()" />
    }
    <pre>{{ state() }}</pre>
    <button id="set" (click)="name.set('Zoe'); email.set('zoe@acme.com')">Set</button>
    <button id="remove" (click)="user.set(null)">Remove</button>
    <button id="reset" (click)="control.reset(); control.disable(); rating.reset(); rating.disable(); saving.set(true)">Reset</button>
    <button id="close" (click)="card().nativeElement.close('method')">Close</button>`
})
export class AppComponent {
  protected readonly card = viewChild.required(UiCard);
  protected readonly name = signal('Ada');
  protected readonly email = signal('ada@acme.com');
  protected readonly user = signal<{ name: string, roles: string[] } | null>({ name: 'Ada', roles: ['admin'] });
  protected readonly team = signal('blue');
  protected readonly on = signal(true);
  protected readonly changes = signal(0);
  protected readonly closed = signal('');
  protected readonly picked = signal('');
  protected readonly control = new FormControl('control');
  protected readonly first = signal(true);
  protected readonly second = signal(false);
  protected readonly rating = new FormControl(3);
  protected readonly previous = new FormControl('previous');
  protected readonly next = new FormControl('next');
  protected readonly saving = signal(false);
  protected readonly state = computed(() => JSON.stringify({ name: this.name(), email: this.email(), on: this.on(), changes: this.changes(), closed: this.closed(), picked: this.picked(), options: [this.first(), this.second()] }));
}
