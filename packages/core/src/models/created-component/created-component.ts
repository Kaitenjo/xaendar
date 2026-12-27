import type { NoArgsFunction } from '@xaendar/types';
import { CREATION } from '../../costants';
import type { _Context } from '../../types/context.type';
import { clear, removeCleanup, resumeScope, suspendScope } from '../../utils/context/context.util';
import { discard } from '../../utils/discard/discard.util';
import { _removeNode } from '../../utils/node-removal/node-removal.util';
import type { CustomElement } from '../custom-element/custom-element';

/**
 * A component `createComponent` created, with the scope holding what is bound to it: the inputs, the events and the
 * directives. It is a cleanup of the context of its owner, when it has one, which destroys it, suspends its bindings and
 * resumes them with itself; its element holds it too (see `CREATION`), and releases it once the framework destroyed the
 * component with the nodes around it.
 */
export class CreatedComponent {
  /**
   * The element of the component, `undefined` until it is created and once it is destroyed with its reference or its
   * owner.
   */
  private _element?: CustomElement;

  /**
   * @param context - The scope holding what is bound to the component.
   * @param _owner - Returns the current context of the owner, `null` without one.
   */
  constructor(public readonly context: _Context, private readonly _owner: NoArgsFunction<_Context> | null) { }

  /**
   * Takes the element of the component, before it is mounted.
   *
   * @param element - The element.
   */
  public hold(element: CustomElement): void {
    this._element = element;
    element[CREATION] = this;
  }

  /**
   * Destroys the component ahead of its owner (see `ComponentRef.destroy`).
   */
  public destroy(): void {
    this._leaveOwner();
    this.dispose();
  }

  /**
   * Destroys the component, as the context of its owner is cleared: removes its element, wherever it is, then what is
   * bound to it.
   */
  public dispose(): void {
    const element = this._element;
    if (element) {
      this._element = undefined;
      // What is bound to it goes below, after its nodes: its destruction has nothing to release
      element[CREATION] = undefined;
      // Out of the document already, taken out with the DOM APIs: its removal would not destroy it
      discard(element);
    }

    clear(this.context);
    // The scope no longer holds one the framework destroyed, which other code inserted again
    if (element?.parentNode) {
      _removeNode(element.parentNode, element);
    }
  }

  /**
   * Releases what is bound to the component, which the framework destroyed with the nodes around it: a block of a
   * template removed the element it was created into. Else the owner would hold it, and its bindings would run, as long as
   * the owner lives.
   */
  public release(): void {
    this._leaveOwner();
    this._element![CREATION] = undefined;
    // Its element stays in the node removed
    clear(this.context, false);
  }

  /**
   * Suspends the bindings of the component, as its owner is suspended.
   */
  public suspend(): void {
    suspendScope(this.context);
  }

  /**
   * Resumes the bindings of the component, as its owner resumes.
   */
  public resume(): void {
    resumeScope(this.context);
  }

  /**
   * Leaves the context of the owner, the one it has now: not the one it had at the creation, when it was not connected
   * yet.
   */
  private _leaveOwner(): void {
    if (this._owner) {
      removeCleanup(this._owner(), this);
    }
  }
}
