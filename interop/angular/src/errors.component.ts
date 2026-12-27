import { Component } from '@angular/core';
import { UiCard, UiInput } from '@acme/ui/angular';

/**
 * What the compiler of Angular has to refuse, a line each, with the code of its error: `verify.mjs` compares them.
 */
@Component({
  selector: 'app-errors',
  imports: [UiCard, UiInput],
  template: `
    <ui-card tone="danger" /> <!-- NG8008 -->
    <ui-card heading="Card" tone="blue" /> <!-- TS2322 -->
    <ui-card heading="Card" [colour]="1" /> <!-- NG8002 -->
    <ui-card heading="Card" (closed)="takeNumber($event.detail)" /> <!-- TS2345 -->
    <ui-card #card heading="Card" (closed)="card.close(1)" /> <!-- TS2345 -->
    <ui-input [value]="1" /> <!-- TS2322 -->
    <ui-input (valueChange)="takeNumber($event)" /> <!-- TS2345 -->
  `
})
export class ErrorsComponent {
  protected takeNumber(value: number): number {
    return value;
  }
}
