import { ComponentRef, createComponent, CreateComponentOptionsWithOptionalTarget, CustomDirective, CustomElement, Directive, Property, type InputSignal } from '@xaendar/core';
import { untracked } from '@xaendar/reactivity';
import { Constructor } from '@xaendar/types';

/**
 * Creates dynamically a component in the DOM and appends it to the element the directive is applied to, or to the `target`
 * of its options. The component is created again when the class or the options change, and destroyed with the directive.
 * Without a class (`null` or `undefined`, as a class loaded lazily before its module arrives), it creates nothing.
 *
 * @template T - The component to create.
 */
@Directive({
  selector: 'componentOutlet'
})
export class ComponentOutlet<T extends CustomElement> extends CustomDirective {
  /**
   * The class of the component to create dynamically: `null` or `undefined` create none, and destroy the one created.
   */
  @Property.required()
  public accessor component!: InputSignal<Constructor<T> | null | undefined>;
  /**
   * The options the component is created with: the bindings of its inputs and of its events, its directives and its content.
   * Without `target`, the component is appended to the element the directive is applied to.
   */
  @Property<InputSignal<CreateComponentOptionsWithOptionalTarget<T> | undefined>>(undefined)
  public accessor options!: InputSignal<CreateComponentOptionsWithOptionalTarget<T> | undefined>;
  /**
   * The reference to the component created. It is used to destroy and dispose the instance correctly when:
   * - the class of the component changes
   * - the options change
   * - the directive is destroyed
   */
  private _componentRef: ComponentRef<T> | null = null;

  /**
   * Registers the effect creating the component with the options given, destroying the previous one first, and creating
   * none without a class. Only the class and the options are tracked: the destruction and the creation run untracked, so
   * that the signals the components read meanwhile (in `onDestroy`, in their constructor) never recreate the component.
   */
  public onInit(): void {
    this.effect(() => {
      const component = this.component();
      const options = this.options();
      untracked(() => {
        this._componentRef?.destroy();
        // Forgotten first: a creation throwing leaves no destroyed component to destroy again
        this._componentRef = null;
        if (component) {
          this._componentRef = createComponent(component, Object.assign({}, options, { owner: this }));
        }
      });
    });
  }

  /**
   * Destroys the component created, if any.
   */
  public onDestroy(): void {
    this._componentRef?.destroy();
  }
}
