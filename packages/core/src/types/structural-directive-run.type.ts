import type { StructuralElement } from './structural-element.type';
import type { StructuralEvaluation } from './structural-evaluation.type';

/**
 * A structural directive applied to an element after the first one it declares, or by a conditional binding (see
 * `StructuralElement.others`). It is what the scope applying the directive disposes.
 */
export type StructuralDirectiveRun = StructuralEvaluation & {
  /**
   * The element the directive is applied to.
   */
  readonly element: StructuralElement;
  /**
   * Stops the directive when the scope applying it is cleared, taking it out of the ones of the element: a function of
   * the module of `renderStructuralElement`, called with the object as `this`.
   */
  readonly dispose: (this: StructuralDirectiveRun) => void;
  /**
   * Suspends the evaluation of the directive, as the component holding the element is suspended.
   */
  readonly suspend: (this: StructuralEvaluation) => void;
  /**
   * Resumes the evaluation of the directive, as the component holding the element resumes.
   */
  readonly resume: (this: StructuralEvaluation) => void;
};
