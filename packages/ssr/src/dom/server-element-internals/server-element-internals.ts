import { ARIA_PROPERTIES } from '../reflected-properties/reflected-properties.util';
import type { ServerHTMLElement } from '../server-html-element/server-html-element';
import type { ServerShadowRoot } from '../types/server-shadow-root.type';

/**
 * The flags of a validity telling an error.
 */
const VALIDITY_FLAGS = ['valueMissing', 'typeMismatch', 'patternMismatch', 'tooLong', 'tooShort', 'rangeUnderflow', 'rangeOverflow', 'stepMismatch', 'badInput', 'customError'] as const satisfies ReadonlyArray<keyof ValidityStateFlags>;

/**
 * The properties of ARIA holding elements, which no attribute of the internals gives.
 */
const ARIA_ELEMENT_PROPERTIES = ['ariaActiveDescendantElement', 'ariaControlsElements', 'ariaDescribedByElements', 'ariaDetailsElements', 'ariaErrorMessageElements', 'ariaFlowToElements', 'ariaLabelledByElements', 'ariaOwnsElements'];

/**
 * The labels of every element of the server.
 */
const NO_LABELS: readonly never[] = Object.freeze([]);

/**
 * The `ElementInternals` of the server DOM: it keeps what the code of a component writes, and answers as the one of a
 * browser does before the element is in a form, so that a template reading it renders the same on both sides.
 *
 * Nothing of it is in the HTML of the page: the role, the ARIA properties and the states are defaults of the element,
 * which the browser gives no attribute, and come when the component hydrates. Written as attributes they would stay after
 * the hydration, and win over the internals.
 */
export class ServerElementInternals {
  /**
   * The custom states of the element: a `Set` stands for the `CustomStateSet` of the browser.
   */
  public readonly states = new Set<string>();
  /**
   * The validity of the element, one object which {@link setValidity} changes: who keeps it reads the new one, as in a
   * browser.
   */
  private readonly _validity = Object.fromEntries([...VALIDITY_FLAGS.map(flag => [flag, false]), ['valid', true]]) as Record<keyof ValidityState, boolean>;
  /**
   * The role and the ARIA properties written, by name.
   */
  private readonly _ariaValues: Record<string, string | null> = {};
  /**
   * The message given to {@link setValidity}, empty without an error.
   */
  private _message = '';

  /**
   * Creates the internals of an element.
   *
   * @param _host - The element.
   * @param _readRoot - Gives the shadow root the element attached, a closed one included, `null` without.
   */
  constructor(private readonly _host: ServerHTMLElement, private readonly _readRoot: () => ServerShadowRoot | null) { }

  static {
    // A browser gives these properties as texts, converting what is assigned
    for (const property of ['role', ...ARIA_PROPERTIES.map(name => `aria${name}`)]) {
      Object.defineProperty(this.prototype, property, {
        configurable: true,
        enumerable: true,
        get(this: ServerElementInternals): string | null {
          return this._ariaValues[property] ?? null;
        },
        set(this: ServerElementInternals, value: unknown): void {
          this._ariaValues[property] = value === null || value === undefined ? null : String(value);
        }
      });
    }

    for (const property of ARIA_ELEMENT_PROPERTIES) {
      Object.defineProperty(this.prototype, property, { configurable: true, enumerable: true, writable: true, value: null });
    }
  }

  /**
   * The shadow root of the element, a closed one included.
   *
   * @returns The shadow root, `null` when the element attached none.
   */
  public get shadowRoot(): ServerShadowRoot | null {
    return this._readRoot();
  }

  /**
   * The form owning the element: none, since the server builds no tree of the page.
   *
   * @returns `null`.
   */
  public get form(): null {
    this._checkFormAssociated('form');
    return null;
  }

  /**
   * The labels of the element: none, since the server builds no tree of the page.
   *
   * @returns An empty array, standing for the `NodeList` of the browser.
   */
  public get labels(): readonly never[] {
    this._checkFormAssociated('labels');
    return NO_LABELS;
  }

  /**
   * Whether the element is validated: not with its `disabled` or `readonly` attribute. A `<fieldset disabled>` holding
   * it is not known.
   *
   * @returns `true` when it is validated.
   */
  public get willValidate(): boolean {
    this._checkFormAssociated('willValidate');
    return !this._host.hasAttribute('disabled') && !this._host.hasAttribute('readonly');
  }

  /**
   * The validity the element set.
   *
   * @returns The flags, and `valid`: always the same object.
   */
  public get validity(): ValidityState {
    this._checkFormAssociated('validity');
    return this._validity;
  }

  /**
   * The message of the validity, which an element that is not validated keeps, as in a browser.
   *
   * @returns The message, empty while the element is valid.
   */
  public get validationMessage(): string {
    this._checkFormAssociated('validationMessage');
    return this._message;
  }

  /**
   * Does nothing: the element is in no form.
   */
  public setFormValue(): void {
    this._checkFormAssociated('setFormValue');
  }

  /**
   * Sets the validity of the element. The anchor the browser takes too is ignored: nothing shows the message.
   *
   * @param flags - The flags of its errors, none for a valid element.
   * @param message - The message of the errors, required with an error.
   * @throws A `TypeError` for an error without a message, as in a browser.
   */
  public setValidity(flags?: ValidityStateFlags | null, message = ''): void {
    this._checkFormAssociated('setValidity');
    const invalid = VALIDITY_FLAGS.some(flag => flags?.[flag]);
    if (invalid && !message) {
      throw new TypeError('setValidity(): a message is required when a flag is true');
    }

    for (const flag of VALIDITY_FLAGS) {
      this._validity[flag] = !!flags?.[flag];
    }

    this._validity.valid = !invalid;
    this._message = invalid ? message : '';
  }

  /**
   * Checks the validity of the element, without the `invalid` event, which nothing hears on the server.
   *
   * @returns `true` when it is valid or not validated.
   */
  public checkValidity(): boolean {
    this._checkFormAssociated('checkValidity');
    return this._validity.valid || !this.willValidate;
  }

  /**
   * Checks the validity of the element as {@link checkValidity} does: there is no one to show the message to.
   *
   * @returns `true` when it is valid or not validated.
   */
  public reportValidity(): boolean {
    this._checkFormAssociated('reportValidity');
    return this.checkValidity();
  }

  /**
   * Refuses a member about the forms on an element that is not form-associated, as the browser does.
   *
   * @param member - The member used.
   * @throws A `NotSupportedError` when the class of the element does not declare `static formAssociated = true`.
   */
  private _checkFormAssociated(member: string): void {
    if (!(this._host.constructor as { formAssociated?: unknown }).formAssociated) {
      throw new DOMException(`ElementInternals.${member}: <${this._host.localName}> is not a form-associated custom element`, 'NotSupportedError');
    }
  }
}
