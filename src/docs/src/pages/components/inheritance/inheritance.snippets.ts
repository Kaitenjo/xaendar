import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `manual-subclass.ts`, shown by the page components/inheritance and the API reference of core.
 */
export const MANUAL_SUBCLASS: SourceFile = {
  name: 'manual-subclass.ts',
  lang: 'ts',
  code: `/**
 * A subclass registered by hand, without @WebComponent: it has no render function of its own.
 */
class PlainStepper extends StepperComponent {}
customElements.define('plain-stepper', PlainStepper);

document.body.append(document.createElement('plain-stepper'));
// ✗ Error: PlainStepper does not seem to have a Render Function`
};

/**
 * The snippet `subclass-template.ts`, shown by the page components/inheritance.
 */
export const SUBCLASS_TEMPLATE: SourceFile = {
  name: 'subclass-template.ts',
  lang: 'ts',
  code: `/**
 * A decorated subclass: it gets its own render function, and can reuse the template of its parent.
 */
@WebComponent({
  selector: 'ex-big-stepper',
  styleUrl: './big-stepper.css',
  templateUrl: '../stepper/stepper.xd.component.html'
})
export class BigStepperComponent extends StepperComponent {}`
};

/**
 * The snippet `steps.ts`, shown by the page components/inheritance.
 */
export const MIXIN: SourceFile = {
  name: 'steps.ts',
  lang: 'ts',
  code: `type Constructor<Type> = new (...args: any[]) => Type;

/**
 * What the mixin adds to a class, for TypeScript.
 */
export interface Stepped {
  step: InputSignal<number>;
  next(): void;
}

export function Steps<Base extends Constructor<CustomElement>>(base: Base): Base & Constructor<Stepped> {
  class Steps extends base {
    @Property(1)
    public accessor step!: InputSignal<number>;

    public readonly count = signal(0);

    public next(): void {
      this.count.update(count => count + this.step());
    }
  }

  return Steps;
}

@WebComponent({
  selector: 'ex-tally',
  templateUrl: './tally.xd.component.html'
})
export class TallyComponent extends Steps(CustomElement) {}`
};
