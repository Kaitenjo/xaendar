import { _getComponentRuntime, ComponentRef, createComponent, CreateComponentOptionsWithOptionalTarget, CustomDirective, CustomElement, Directive, Property, type InputSignal } from '@xaendar/core';
import { membersOf } from '@xaendar/internals/dom';
import { untracked } from '@xaendar/reactivity';
import { Constructor, NoArgsVoidFunction } from '@xaendar/types';
import { rememberScroll } from '../../utils/remember-scroll/remember-scroll.utils';

/**
 * Creates dynamically a component in the DOM and appends it to the element the directive is applied to, or to the `target`
 * of its options. The component is created again when the class or the options change, and destroyed with the directive.
 * Without a class (`null` or `undefined`, as a class loaded lazily before its module arrives), it creates nothing.
 *
 * With `keepAlive`, the component left when the class changes is kept out of the document with its state instead, one for
 * each class, and shown again when its class comes back: it runs `onDisconnect` and `onConnect`, and `onDestroy` only once it is kept no longer.
 *
 * The server writes the component with its content into the element, which the browser adopts as it creates the component
 * of the same class: until the class is there, as one loaded lazily, the HTML of the server stays.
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
   * Whether the component left when the class changes is kept, to be shown again when its class comes back: `false` by
   * default. The components kept are destroyed when the options change, once it is `false` and with the directive.
   */
  @Property<InputSignal<boolean>>(false)
  public accessor keepAlive!: InputSignal<boolean>;
  /**
   * The components kept out of the document, by class, each with what gives back its scroll.
   */
  private readonly _kept = new Map<Constructor<T>, { readonly ref: ComponentRef<T>, readonly restoreScroll: NoArgsVoidFunction }>();
  /**
   * The class of the component shown.
   */
  private _shown: Constructor<T> | null | undefined;
  /**
   * The options the components were created with.
   */
  private _options: CreateComponentOptionsWithOptionalTarget<T> | undefined;
  /**
   * The reference to the component created. It is used to destroy and dispose the instance correctly when:
   * - the class of the component changes
   * - the options change
   * - the directive is destroyed
   */
  private _componentRef: ComponentRef<T> | null = null;

  /**
   * Registers the effect creating the component with the options given, destroying the previous one first, and creating
   * none without a class, or keeping it with `keepAlive`. Only the inputs are tracked: the destruction and the creation run untracked, so
   * that the signals the components read meanwhile (in `onDestroy`, in their constructor) never recreate the component.
   * On the server, where the effects do not run, the component is created once, into the page.
   */
  public onInit(): void {
    // Only a server gives the components a runtime creating them: a `window` is there in a spec rendering as it does
    if (_getComponentRuntime().createComponent) {
      const component = this.component();
      component && createOwned(this, component, this.options());
      return;
    }

    this.effect(() => {
      const component = this.component();
      const options = this.options();
      const keepAlive = this.keepAlive();
      untracked(() => {
        if (options === this._options && component === this._shown && this._componentRef) {
          // Only `keepAlive` changed: the component shown stays
          if (!keepAlive) {
            this._forget();
          }

          return;
        }

        if (keepAlive && options === this._options) {
          this._keep();
        } else {
          this._componentRef?.destroy();
          this._forget();
        }

        // Forgotten first: a creation throwing leaves no destroyed component to destroy again
        this._componentRef = null;
        this._shown = component;
        this._options = options;
        if (component) {
          this._componentRef = this._show(component) ?? createOwned(this, component, options);
        }
      });
    });
  }

  /**
   * Destroys the component created, if any, and the ones kept.
   */
  public onDestroy(): void {
    this._componentRef?.destroy();
    this._forget();
  }

  /**
   * Destroys the components kept.
   */
  private _forget(): void {
    this._kept.forEach(({ ref }) => ref.destroy());
    this._kept.clear();
  }

  /**
   * Keeps the component shown, if any, removed with the DOM APIs so that it is suspended, not destroyed.
   */
  private _keep(): void {
    const ref = this._componentRef;
    if (ref) {
      this._kept.set(this._shown!, { ref, restoreScroll: rememberScroll(ref.element) });
      ref.element.remove();
    }
  }

  /**
   * Shows again the component kept for a class.
   *
   * @param component - The class.
   * @returns The reference to the component, `undefined` when none is kept.
   */
  private _show(component: Constructor<T>): ComponentRef<T> | undefined {
    const kept = this._kept.get(component);
    if (kept) {
      this._kept.delete(component);
      membersOf(this._options?.target ?? this.element).append(kept.ref.element);
      kept.restoreScroll();
    }

    return kept?.ref;
  }
}

/**
 * Creates a component owned by a directive.
 *
 * @param owner - The directive.
 * @param component - The class of the component.
 * @param options - The options it is created with, if any.
 * @returns The reference to the component.
 */
function createOwned<T extends CustomElement>(owner: CustomDirective, component: Constructor<T>, options: CreateComponentOptionsWithOptionalTarget<T> | undefined): ComponentRef<T> {
  return createComponent(component, Object.assign({}, options, { owner }));
}
