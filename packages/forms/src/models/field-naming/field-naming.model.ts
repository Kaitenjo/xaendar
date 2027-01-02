import type { NativeFormField } from '../../types/native-form-field.type';
import { isNativeFormField } from '../../utils/form-field/form-field.utils';

/**
 * The attributes the field is given, with the properties of `ElementInternals` standing for them.
 */
const ARIA_PROPERTIES = { 'aria-label': 'ariaLabel', 'aria-description': 'ariaDescription', 'aria-invalid': 'ariaInvalid' } as const;

/**
 * Gives the native field inside a component its name, its description and its state not valid, for the assistive
 * technologies: they read the field holding the focus, and what the page writes for the component stops at the shadow
 * root. A component with a role is read itself: its `ElementInternals` takes the name and the description, and its fields
 * are left alone.
 *
 * What the component writes there itself wins, each on its own.
 */
export class FieldNaming {
  /**
   * The field given the texts, or the `ElementInternals` of a component with a role, `undefined` while there is none.
   */
  private _target?: NativeFormField | ElementInternals;
  /**
   * The texts given to the target, by attribute: another one found there is of the component.
   */
  private _given: Partial<Record<keyof typeof ARIA_PROPERTIES, string>> = {};
  /**
   * The labels of the page given to the target.
   */
  private _labels: readonly Element[] = [];

  /**
   * Gives the field the texts, a label and a description, the labels of the page when it has no other name, and
   * `aria-invalid`, and takes back what was given to the one it replaces.
   *
   * @param host - The component.
   * @param internals - Its `ElementInternals`, `null` where the DOM has none.
   * @param anchor - The element the component shows the message of its validity on, if it gives one.
   * @param label - The name, empty for none.
   * @param description - The description, empty for none.
   * @param labels - The labels of the page.
   * @param invalid - Whether the component has errors.
   */
  public update(host: Element, internals: ElementInternals | null, anchor: Element | undefined, label: string, description: string, labels: ArrayLike<Element>, invalid: boolean): void {
    const hasRole = !!internals?.role || host.hasAttribute('role');
    const target = hasRole ? internals : this._findField(host, anchor);
    if (target !== this._target) {
      this._write('', '', '', []);
      this._target = target ?? undefined;
      this._given = {};
      this._labels = [];
    }

    // The browser gives the validity of the component, and its labels, to the one with a role
    this._write(label, description, invalid && !hasRole ? 'true' : '', labels);
  }

  /**
   * Writes the texts and the labels on the target, if any.
   *
   * @param label - The name.
   * @param description - The description.
   * @param invalid - The value of `aria-invalid`.
   * @param labels - The labels of the page.
   */
  private _write(label: string, description: string, invalid: string, labels: ArrayLike<Element>): void {
    const target = this._target;
    if (target) {
      this._writeText(target, 'aria-label', label);
      this._writeText(target, 'aria-description', description);
      this._writeText(target, 'aria-invalid', invalid);
      if (target instanceof Element) {
        this._writeLabels(target, labels);
      }
    }
  }

  /**
   * Writes a text on the target, an empty one removing it, unless the component wrote one there.
   *
   * @param target - The target.
   * @param name - The name of the attribute.
   * @param text - The text.
   */
  private _writeText(target: NativeFormField | ElementInternals, name: keyof typeof ARIA_PROPERTIES, text: string): void {
    const isField = target instanceof Element;
    const current = (isField ? target.getAttribute(name) : target[ARIA_PROPERTIES[name]]) ?? '';
    const isOwn = current !== '' && current !== this._given[name];
    this._given[name] = isOwn ? '' : text;
    if (isOwn || current === text) {
      return;
    }

    if (!isField) {
      target[ARIA_PROPERTIES[name]] = text || null;
    } else if (text) {
      target.setAttribute(name, text);
    } else {
      target.removeAttribute(name);
    }
  }

  /**
   * Names the field with the labels of the page, given as elements since no `id` reaches them from inside the shadow
   * root, and takes them back once the field has another name.
   *
   * @param field - The field.
   * @param pageLabels - The labels of the component.
   */
  private _writeLabels(field: NativeFormField, pageLabels: ArrayLike<Element>): void {
    // The attribute is empty when elements were given: one holding ids is of the component, as elements never given here
    if (field.getAttribute('aria-labelledby') || field.ariaLabelledByElements && !this._labels.length) {
      this._labels = [];
      return;
    }

    const labels = field.labels?.length || field.getAttribute('aria-label') ? [] : Array.from(pageLabels);
    if (labels.length !== this._labels.length || labels.some((label, index) => label !== this._labels[index])) {
      field.ariaLabelledByElements = labels.length ? labels : null;
      this._labels = labels;
    }
  }

  /**
   * Finds the native field the assistive technologies read in the component: its anchor, else the first one of its
   * shadow root.
   *
   * @param host - The component.
   * @param anchor - The element the component shows the message of its validity on, if it gives one.
   * @returns The field, `undefined` when the component has none.
   */
  private _findField(host: Element, anchor: Element | undefined): NativeFormField | undefined {
    const field = anchor ?? host.shadowRoot!.querySelector('input:not([type="hidden"]), select, textarea');
    return field && isNativeFormField(field) ? field : undefined;
  }
}
