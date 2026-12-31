import type { _Context } from './context.type';
import type { RenderElement } from './render-element.type';
import type { StructuralDirectiveRun } from './structural-directive-run.type';
import type { StructuralEvaluation } from './structural-evaluation.type';
import type { StructuralUpdateState } from './structural-update-state.type';

/**
 * An element structural directives are applied to (see `renderStructuralElement`), with the first of the ones it
 * declares, whose evaluation it is. Where it renders, and the scope it renders in, are in its container in the scope
 * holding it (see `POSITION`, `CONTENT`). It is what the scope holding the element disposes.
 *
 * N.B. Deliberate, to save memory: the element is the evaluation of its first structural directive, the only one in
 * almost every template, so that such an element costs one object and one effect: no object for the directive, no list
 * of one directive. Do not give the first directive an object of its own.
 */
export type StructuralElement = StructuralEvaluation & {
  /**
   * The scope holding the element, owning the structural directives it declares.
   */
  readonly context: _Context;
  /**
   * The element, a constant of the module of the template.
   */
  readonly config: RenderElement;
  /**
   * Whether the element is rendered.
   */
  rendered: boolean;
  /**
   * Whether the component holding the element is suspended (see `suspendScope`), removed from the document with the DOM
   * APIs: an element rendered meanwhile, by an asynchronous outcome, is suspended too, or it would run, and hold the
   * component, for good.
   */
  suspended: boolean;
  /**
   * Where the update of the element stands.
   */
  state: StructuralUpdateState;
  /**
   * The other structural directives applied to the element, in the order they were applied: the ones it declares after
   * the first, then the ones of the selected branches of its conditional bindings. `null` when there is none.
   *
   * N.B. Deliberate, to save memory: `null` instead of an empty array, and an array of the exact length, replaced when
   * a directive is applied or removed. Do not create it before a directive needs it, nor `push` into it.
   */
  others: readonly StructuralDirectiveRun[] | null;
  /**
   * Stops the first structural directive, and the updates of the element, when the scope holding it is cleared: a
   * function of the module of `renderStructuralElement`, called with the object as `this`.
   */
  readonly dispose: (this: StructuralElement) => void;
  /**
   * Suspends the evaluation of the directive, as the component holding the element is suspended.
   */
  readonly suspend: (this: StructuralElement) => void;
  /**
   * Resumes the evaluation of the directive, as the component holding the element resumes.
   */
  readonly resume: (this: StructuralElement) => void;
  /**
   * Evaluates the directives again and updates the element at once, when they are queued to: before the scope holding the
   * element refreshes what the element renders.
   */
  readonly settle: (this: StructuralElement) => void;
};
