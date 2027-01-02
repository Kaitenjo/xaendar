/**
 * A value a component gives its form.
 */
type FormValue = File | string | FormData | null;

/**
 * An element holding fake internals, with the form callbacks the browser calls on a form-associated element.
 */
type Host = HTMLElement & {
  formResetCallback?(): void;
  formDisabledCallback?(disabled: boolean): void;
};

/**
 * The flags of `ValidityState` an element sets with `setValidity`, `valid` being derived from them.
 */
const VALIDITY_FLAGS = ['valueMissing', 'typeMismatch', 'patternMismatch', 'tooLong', 'tooShort', 'rangeUnderflow', 'rangeOverflow', 'stepMismatch', 'badInput', 'customError'] as const;

/**
 * What the observer of an installation follows in the document, the shadow roots and the other roots holding its hosts:
 * what disables or enables them.
 */
const OBSERVED: MutationObserverInit = { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled'] };

/**
 * The installation in place, `null` while none is: the hosts it knows exist only while it does.
 */
let installation: Installation | null = null;

/**
 * Installs fake `ElementInternals` where the DOM has none, as happy-dom: `attachInternals()` gives a component an
 * object behaving as the browser's, so that `FormAssociatedDirective` of `@xaendar/forms` and the code setting a role or
 * custom states run in a spec as they do in the page. Where the DOM has its own, a real browser, it changes nothing and
 * the spec reads the real ones.
 *
 * The fake keeps the value and the state `setFormValue` gives (`formValue`, `formState` of `FakeElementInternals`),
 * the validity `setValidity` sets, throwing as the browser does for an error without a message or an anchor outside the
 * element, `validity`, `validationMessage` and `willValidate` (`false` while a `disabled` attribute, a disabled
 * `<fieldset>` or a `readonly` attribute bars it), `checkValidity()` and `reportValidity()` dispatching a cancelable
 * `invalid`, `states` (a `Set`, since happy-dom matches no `:state()`), `form` (the form holding the element, or the one
 * its `form` attribute names), `labels`, `shadowRoot`, and the ARIA properties as plain properties. The form members
 * throw for an element that is not form-associated, `attachInternals()` for an element that is not a custom element or
 * holds its internals already, as in the browser.
 *
 * It also gives the forms what happy-dom leaves out for form-associated elements: `form.reset()` calls the
 * `formResetCallback` of the ones the form owns once its `reset` event is not cancelled, `form.checkValidity()`,
 * `reportValidity()` and `requestSubmit()` check them too, after the native fields, `form.elements` has them in the order
 * of the document, and a `disabled` attribute or a `<fieldset disabled>` calls their `formDisabledCallback`, in a
 * microtask (`await whenStable()` before reading what it changed). `FormData` still leaves them out: read `formValue`.
 *
 * Install it before the components attach their internals (`FormAssociatedDirective` attaches them in its first update,
 * after the render), and dispose of it after the test (`using`, or `[Symbol.dispose]()` in an `afterEach`): disposing
 * puts back what it replaced and forgets the elements, whose internals stay readable.
 *
 * @example
 * ```ts
 * using internals = installFakeElementInternals();
 * const fixture = createFixture(RatingFormComponent);
 * const rating = fixture.query('ex-rating-input')!;
 *
 * rating.shadowRoot!.querySelector('button')!.click();
 * await fixture.whenStable();
 * const fake = getDirective(rating, FormAssociatedDirective)!.internals as FakeElementInternals;
 * expect(fake.formValue).toBe('1');
 * ```
 *
 * @returns What disposes of the fake: does nothing where the DOM has `ElementInternals` of its own, or while another
 *   installation is in place.
 */
export function installFakeElementInternals(): Disposable {
  if ('attachInternals' in HTMLElement.prototype) {
    return { [Symbol.dispose]: noop };
  }

  const current = new Installation();
  installation = current;
  return { [Symbol.dispose]: () => current.dispose() };
}

/**
 * Does nothing: the disposal of an installation that installed nothing.
 */
function noop(): void {
  // Nothing was installed
}

/**
 * The fake internals in place: the hosts holding them, the observer following what disables them, and what the
 * prototypes held before.
 */
class Installation {
  /**
   * The hosts holding internals, with them.
   */
  public readonly hosts = new Map<Host, FakeInternals>();
  /**
   * The hosts disabled at the last check, whose `formDisabledCallback` was called with `true`.
   */
  private readonly _disabled = new Set<Host>();
  /**
   * Follows the attributes and the moves that may disable or enable a host.
   */
  private readonly _observer = new MutationObserver(() => this.check());
  /**
   * Whether a check is queued.
   */
  private _queued = false;
  /**
   * The `reset` of the forms, which happy-dom runs without the form-associated elements.
   */
  private readonly _reset = Object.getOwnPropertyDescriptor(HTMLFormElement.prototype, 'reset')!;
  /**
   * The `checkValidity` of the forms, which happy-dom runs without the form-associated elements.
   */
  private readonly _checkValidity = Object.getOwnPropertyDescriptor(HTMLFormElement.prototype, 'checkValidity')!;
  /**
   * The `elements` of the forms, where happy-dom leaves the form-associated elements out.
   */
  private readonly _elements = Object.getOwnPropertyDescriptor(HTMLFormElement.prototype, 'elements')!;
  /**
   * The `attachShadow` of the elements, wrapped to follow each new shadow root.
   */
  private readonly _attachShadow = Object.getOwnPropertyDescriptor(Element.prototype, 'attachShadow')!;

  /**
   * Installs `attachInternals` and the methods of the forms, and follows what may disable or enable a host: the
   * document, the open shadow roots already in it (in the roots of its elements, nested ones included), every shadow
   * root attached from then on (`attachShadow` is wrapped while the installation is in place), and at each check the
   * root holding each host. A host out of any tree when it attaches its internals (in its constructor) is thus seen
   * once inserted into one of them; inserted into a detached container, or into a closed shadow root attached before the
   * installation, it is seen only once a check finds it there (another host attaching, a change in a followed root).
   */
  constructor() {
    const self = this;
    const observer = this._observer;
    observer.observe(document, OBSERVED);
    observeShadowRoots(document, observer);
    const reset = this._reset.value as HTMLFormElement['reset'];
    const checkValidity = this._checkValidity.value as HTMLFormElement['checkValidity'];
    const attachShadow = this._attachShadow.value as Element['attachShadow'];
    define(HTMLElement.prototype, 'attachInternals', function attachInternals(this: HTMLElement): ElementInternals {
      return self.attach(this);
    });
    define(Element.prototype, 'attachShadow', function (this: Element, init: ShadowRootInit): ShadowRoot {
      const root = attachShadow.call(this, init);
      observer.observe(root, OBSERVED);
      return root;
    });
    define(HTMLFormElement.prototype, 'reset', function (this: HTMLFormElement): void {
      self.resetForm(this, reset);
    });
    define(HTMLFormElement.prototype, 'checkValidity', function (this: HTMLFormElement): boolean {
      return self.checkForm(this, checkValidity);
    });
    const elements = this._elements.get as () => HTMLFormControlsCollection;
    Object.defineProperty(HTMLFormElement.prototype, 'elements', {
      configurable: true,
      enumerable: true,
      get(this: HTMLFormElement) {
        return self.elementsOf(this, elements.call(this));
      }
    });
  }

  /**
   * Gives an element its internals.
   *
   * @param host - The element.
   * @returns Its internals.
   * @throws A `NotSupportedError` for an element that is not a custom element (a native or customized built-in element,
   *   one whose name no class of its registry defines, or not upgraded yet), or holds its internals already.
   */
  public attach(host: Host): ElementInternals {
    // The element's registry where scoped registries exist, else the global one
    const registry = (host as { customElementRegistry?: CustomElementRegistry | null }).customElementRegistry ?? customElements;
    const definition = registry.get(host.localName);
    if (!definition || !(host instanceof definition)) {
      throw new DOMException('Failed to execute \'attachInternals\' on \'HTMLElement\': Unable to attach ElementInternals to non-custom elements.', 'NotSupportedError');
    }

    if (this.hosts.has(host)) {
      throw new DOMException('Failed to execute \'attachInternals\' on \'HTMLElement\': ElementInternals for the specified element was already attached.', 'NotSupportedError');
    }

    const internals = new FakeInternals(host);
    this.hosts.set(host, internals);
    this._queueCheck();
    return internals as unknown as ElementInternals;
  }

  /**
   * Resets a form as the browser does: its native fields and its `reset` event, then, unless a listener cancelled the
   * event, the `formResetCallback` of the form-associated elements it owns.
   *
   * @param form - The form.
   * @param reset - The `reset` of happy-dom.
   */
  public resetForm(form: HTMLFormElement, reset: () => void): void {
    // happy-dom resets the fields, then dispatches the event with the dispatchEvent of the form: an own one wrapping it
    // during the call keeps the event, whose cancellation is read once every listener ran, even when one stopped its
    // propagation before it reached the form. Called on happy-dom's proxy of the form, reading its dispatchEvent binds
    // the method to the form as an own property: read before the own descriptor, the method bound is the one put back
    const dispatchEvent = form.dispatchEvent;
    const own = Object.getOwnPropertyDescriptor(form, 'dispatchEvent');
    let dispatched: Event | undefined;
    const wrapper = (event: Event): boolean => {
      dispatched ??= event;
      return dispatchEvent.call(form, event);
    };
    define(form, 'dispatchEvent', wrapper);
    try {
      reset.call(form);
    } finally {
      // happy-dom binds a method to the form, as an own property, the first time its proxy reads it: one bound meanwhile
      // replaced the wrapper, and stays
      if (Object.getOwnPropertyDescriptor(form, 'dispatchEvent')?.value === wrapper) {
        own ? Object.defineProperty(form, 'dispatchEvent', own) : Reflect.deleteProperty(form, 'dispatchEvent');
      }
    }

    if (!dispatched!.defaultPrevented) {
      for (const [host, internals] of this.hosts) {
        if (isFormAssociated(host) && owns(internals, form)) {
          host.formResetCallback?.();
        }
      }
    }
  }

  /**
   * Checks the validity of a form as the browser does: its native fields, then the form-associated elements it owns,
   * each invalid one dispatching its `invalid`.
   *
   * @param form - The form.
   * @param checkValidity - The `checkValidity` of happy-dom.
   * @returns Whether every field of the form is valid.
   */
  public checkForm(form: HTMLFormElement, checkValidity: () => boolean): boolean {
    let valid = checkValidity.call(form);
    for (const [host, internals] of this.hosts) {
      if (isFormAssociated(host) && owns(internals, form) && !internals.checkValidity()) {
        valid = false;
      }
    }

    return valid;
  }

  /**
   * Gives the elements of a form as the browser does: its native ones and the form-associated elements it owns, in the
   * order of the document.
   *
   * @param form - The form.
   * @param native - The elements happy-dom gives.
   * @returns The collection, the one of happy-dom when the form owns no form-associated element.
   */
  public elementsOf(form: HTMLFormElement, native: HTMLFormControlsCollection): HTMLFormControlsCollection {
    const owned = Array.from(this.hosts).filter(([host, internals]) => isFormAssociated(host) && owns(internals, form)).map(([host]) => host as Element);
    if (!owned.length) {
      return native;
    }

    const elements = Array.from(native).concat(owned).sort((first, second) => first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
    const named = (name: string) => native.namedItem(name) ?? owned.find(element => element.id === name || element.getAttribute('name') === name) ?? null;
    return new Proxy(native, {
      get: (_, name) => {
        switch (name) {
          case 'item':
            return (index: number) => elements[index] ?? null;
          case 'namedItem':
            return named;
          default:
            // The indexes, the length and the iterator are the ones of the array, any other name the one of a field
            return typeof name === 'symbol' || name === 'length' || /^\d+$/.test(name) ? Reflect.get(elements, name) : named(name) ?? undefined;
        }
      }
    });
  }

  /**
   * Calls the `formDisabledCallback` of the form-associated hosts whose disabled state changed, and follows the roots
   * holding them now.
   */
  public check(): void {
    this._queued = false;
    for (const host of this.hosts.keys()) {
      const root = host.getRootNode();
      if (root !== host) {
        this._observer.observe(root, OBSERVED);
      }

      if (!isFormAssociated(host)) {
        continue;
      }

      const disabled = isDisabled(host);
      if (disabled !== this._disabled.has(host)) {
        disabled ? this._disabled.add(host) : this._disabled.delete(host);
        host.formDisabledCallback?.(disabled);
      }
    }
  }

  /**
   * Puts back what the installation replaced, unless something replaced it since, and forgets the hosts.
   */
  public dispose(): void {
    if (installation !== this) {
      return;
    }

    installation = null;
    this._observer.disconnect();
    this.hosts.clear();
    this._disabled.clear();
    delete (HTMLElement.prototype as Partial<HTMLElement>).attachInternals;
    Object.defineProperty(HTMLFormElement.prototype, 'reset', this._reset);
    Object.defineProperty(HTMLFormElement.prototype, 'checkValidity', this._checkValidity);
    Object.defineProperty(HTMLFormElement.prototype, 'elements', this._elements);
    Object.defineProperty(Element.prototype, 'attachShadow', this._attachShadow);
  }

  /**
   * Queues a check of the disabled states, once however many hosts attach meanwhile: in a microtask, as the browser
   * would have called the callbacks when the element was inserted, never inside the code attaching the internals.
   */
  private _queueCheck(): void {
    if (!this._queued) {
      this._queued = true;
      queueMicrotask(() => {
        if (installation === this && this._queued) {
          this.check();
        }
      });
    }
  }
}

/**
 * The fake `ElementInternals` of an element.
 */
class FakeInternals {
  /**
   * The role of the element for assistive technologies; the other ARIA properties are plain properties too.
   */
  public role: string | null = null;
  /**
   * The custom states of the element: a `Set` stands for the `CustomStateSet` of the browser.
   */
  public readonly states = new Set<string>();
  /**
   * The flags of the validity.
   */
  private _flags: ValidityStateFlags = {};
  /**
   * The message of the validity, empty while it is valid.
   */
  private _message = '';
  /**
   * The value given to `setFormValue`.
   */
  private _value: FormValue = null;
  /**
   * The state given to `setFormValue`.
   */
  private _state: FormValue = null;

  /**
   * Creates the internals of an element.
   *
   * @param _host - The element.
   */
  constructor(private readonly _host: Host) { }

  /**
   * The shadow root of the element.
   *
   * @returns The shadow root, `null` when it has none.
   */
  public get shadowRoot(): ShadowRoot | null {
    return this._host.shadowRoot;
  }

  /**
   * The value given to `setFormValue`.
   *
   * @returns The value, `null` before one is given.
   */
  public get formValue(): FormValue {
    return this._value;
  }

  /**
   * The state given to `setFormValue`, its value when none was.
   *
   * @returns The state, `null` before one is given.
   */
  public get formState(): FormValue {
    return this._state;
  }

  /**
   * The form owning the element: the one its `form` attribute names in its tree, else the one holding it.
   *
   * @returns The form, `null` when none owns the element.
   */
  public get form(): HTMLFormElement | null {
    this._checkFormAssociated('form');
    const host = this._host;
    const id = host.getAttribute('form');
    if (id === null) {
      return host.closest('form');
    }

    const root = host.getRootNode() as Partial<DocumentOrShadowRoot & NonElementParentNode>;
    const form = root.getElementById?.(id);
    return form instanceof HTMLFormElement ? form : null;
  }

  /**
   * The labels of the element: the ones naming its `id` in their `for`, in its tree, then the one holding it without a
   * `for`.
   *
   * @returns The labels, in an array standing for the `NodeList` of the browser.
   */
  public get labels(): NodeListOf<HTMLLabelElement> {
    this._checkFormAssociated('labels');
    const host = this._host;
    const labels = new Array<HTMLLabelElement>();
    const id = host.id;
    if (id) {
      const root = host.getRootNode() as unknown as ParentNode;
      for (const label of Array.from(root.querySelectorAll('label[for]'))) {
        if ((label as HTMLLabelElement).htmlFor === id) {
          labels.push(label as HTMLLabelElement);
        }
      }
    }

    const holding = host.closest('label');
    if (holding && !holding.hasAttribute('for') && !labels.includes(holding)) {
      labels.push(holding);
    }

    return labels as unknown as NodeListOf<HTMLLabelElement>;
  }

  /**
   * Whether the element is validated: not while it is disabled or `readonly`.
   *
   * @returns `true` when it is validated.
   */
  public get willValidate(): boolean {
    this._checkFormAssociated('willValidate');
    return !isDisabled(this._host) && !this._host.hasAttribute('readonly');
  }

  /**
   * The validity the element set.
   *
   * @returns The flags, with `valid` derived from them.
   */
  public get validity(): ValidityState {
    this._checkFormAssociated('validity');
    const validity: Record<string, boolean> = { valid: this._isValid() };
    for (const flag of VALIDITY_FLAGS) {
      validity[flag] = !!this._flags[flag];
    }

    return Object.freeze(validity) as unknown as ValidityState;
  }

  /**
   * The message the browser would show.
   *
   * @returns The message of the validity, empty while the element is valid or not validated.
   */
  public get validationMessage(): string {
    this._checkFormAssociated('validationMessage');
    return this.willValidate && !this._isValid() ? this._message : '';
  }

  /**
   * Keeps the value the element gives its form.
   *
   * @param value - The value.
   * @param state - The state, the value by default.
   */
  public setFormValue(value: FormValue, state?: FormValue): void {
    this._checkFormAssociated('setFormValue');
    this._value = value;
    this._state = state === undefined ? value : state;
  }

  /**
   * Sets the validity of the element, as the browser does.
   *
   * @param flags - The flags of its errors, none for a valid element.
   * @param message - The message of the errors, required with an error.
   * @param anchor - The element of its shadow root the browser shows the message on.
   * @throws A `TypeError` for an error without a message, a `NotFoundError` for an anchor that is not in the element.
   */
  public setValidity(flags: ValidityStateFlags = {}, message?: string, anchor?: HTMLElement): void {
    this._checkFormAssociated('setValidity');
    const invalid = VALIDITY_FLAGS.some(flag => flags[flag]);
    if (invalid && !message) {
      throw new TypeError('Failed to execute \'setValidity\' on \'ElementInternals\': The second argument should not be empty if one or more flags in the first argument are true.');
    }

    if (anchor && !isShadowIncludingDescendant(anchor, this._host)) {
      throw new DOMException('Failed to execute \'setValidity\' on \'ElementInternals\': The Element argument should be a shadow-including descendant.', 'NotFoundError');
    }

    this._flags = { ...flags };
    this._message = invalid ? message! : '';
  }

  /**
   * Checks the validity of the element, as the browser does.
   *
   * @returns `true` when it is valid or not validated; `false` otherwise, after dispatching a cancelable `invalid`.
   */
  public checkValidity(): boolean {
    this._checkFormAssociated('checkValidity');
    if (!this.willValidate || this._isValid()) {
      return true;
    }

    this._host.dispatchEvent(new Event('invalid', { cancelable: true }));
    return false;
  }

  /**
   * Checks the validity of the element as {@link checkValidity} does: the browser would then show the message, which
   * the fake does not.
   *
   * @returns `true` when it is valid or not validated.
   */
  public reportValidity(): boolean {
    this._checkFormAssociated('reportValidity');
    return this.checkValidity();
  }

  /**
   * Tells whether no flag of the validity is set.
   *
   * @returns `true` when the element is valid.
   */
  private _isValid(): boolean {
    return !VALIDITY_FLAGS.some(flag => this._flags[flag]);
  }

  /**
   * Throws as the browser does when a form member is used on an element that is not form-associated.
   *
   * @param member - The member used.
   * @throws A `NotSupportedError` when the class of the element does not declare `static formAssociated = true`.
   */
  private _checkFormAssociated(member: string): void {
    if (!isFormAssociated(this._host)) {
      throw new DOMException(`Failed to read or execute '${member}' on 'ElementInternals': The target element is not a form-associated custom element.`, 'NotSupportedError');
    }
  }
}

/**
 * Replaces a method of a prototype, as the native ones are defined.
 *
 * @param prototype - The prototype.
 * @param name - The name of the method.
 * @param value - The method.
 */
function define(prototype: object, name: string, value: unknown): void {
  Object.defineProperty(prototype, name, { configurable: true, enumerable: false, writable: true, value });
}

/**
 * Observes the open shadow roots under a root, nested ones included.
 *
 * @param root - The document or a shadow root.
 * @param observer - The observer of the installation.
 */
function observeShadowRoots(root: Document | ShadowRoot, observer: MutationObserver): void {
  for (const element of Array.from(root.querySelectorAll('*'))) {
    const shadowRoot = element.shadowRoot;
    if (shadowRoot) {
      observer.observe(shadowRoot, OBSERVED);
      observeShadowRoots(shadowRoot, observer);
    }
  }
}

/**
 * Tells whether a form owns the element of internals. happy-dom gives the code a proxy of its forms, which the form
 * holding the element is, but calls their methods on the form itself: compared with `isSameNode` when the method runs
 * on the form, with `===` when it was called on the proxy (`HTMLFormElement.prototype.reset.call(form)`).
 *
 * @param internals - The internals of the element.
 * @param form - The form.
 * @returns `true` when the form owns the element.
 */
function owns(internals: FakeInternals, form: HTMLFormElement): boolean {
  const owner = internals.form;
  return owner === form || owner?.isSameNode(form) === true;
}

/**
 * Tells whether an element is form-associated: its class declares `static formAssociated = true`.
 *
 * @param host - The element.
 * @returns `true` when it is form-associated.
 */
function isFormAssociated(host: Host): boolean {
  return (host.constructor as { formAssociated?: unknown }).formAssociated === true;
}

/**
 * Tells whether an element is disabled as the browser tells a form-associated element: by its own `disabled`
 * attribute, or by a disabled `<fieldset>` holding it outside of its first `<legend>`.
 *
 * @param host - The element.
 * @returns `true` when it is disabled.
 */
function isDisabled(host: Host): boolean {
  if (host.hasAttribute('disabled')) {
    return true;
  }

  for (let fieldset = host.parentElement?.closest('fieldset[disabled]'); fieldset; fieldset = fieldset.parentElement?.closest('fieldset[disabled]')) {
    if (!fieldset.querySelector(':scope > legend')?.contains(host)) {
      return true;
    }
  }

  return false;
}

/**
 * Tells whether a node is inside an element, in its shadow root or in the ones its descendants hold.
 *
 * @param node - The node.
 * @param host - The element.
 * @returns `true` when the node is a shadow-including descendant of the element.
 */
function isShadowIncludingDescendant(node: Node, host: Host): boolean {
  let current: Node | null = node;
  while (current) {
    current = current instanceof ShadowRoot ? current.host : current.parentNode;
    if (current === host) {
      return true;
    }
  }

  return false;
}
