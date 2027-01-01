import { describe, expect, it, vi } from 'vitest';
import { ServerCustomElementRegistry } from '../server-custom-element-registry/server-custom-element-registry';
import { ServerHTMLElement } from '../server-html-element/server-html-element';

const registry = new ServerCustomElementRegistry();
vi.stubGlobal('customElements', registry);

class FieldElement extends ServerHTMLElement {
  public static formAssociated = true;
}
registry.define('field-element', FieldElement as unknown as CustomElementConstructor);

class PlainElement extends ServerHTMLElement { }
registry.define('plain-element', PlainElement as unknown as CustomElementConstructor);

describe('ServerElementInternals', () => {
  it('keeps the role, the ARIA properties and the states, writing nothing on the element', () => {
    const element = new PlainElement();
    const internals = element.attachInternals();
    expect([internals.role, internals.ariaLabel, internals.ariaValueNow, internals.ariaLabelledByElements, internals.states.size]).toEqual([null, null, null, null, 0]);

    internals.role = 'note';
    internals.ariaLabel = 'New';
    internals.ariaHidden = null;
    internals.states.add('ready');

    expect([internals.role, internals.ariaLabel, internals.states.has('ready')]).toEqual(['note', 'New', true]);
    expect([...element.getAttributeNames()]).toEqual([]);
    expect(new PlainElement().attachInternals().role).toBeNull();
  });

  it('converts to a text what is assigned to an ARIA property, as a browser', () => {
    const internals = new PlainElement().attachInternals();
    Object.assign(internals, { ariaValueNow: 5, ariaLabel: undefined });

    expect([internals.ariaValueNow, internals.ariaLabel]).toEqual(['5', null]);
  });

  it('is in no form and has no label', () => {
    const internals = new FieldElement().attachInternals();
    internals.setFormValue('a');

    expect(internals.form).toBeNull();
    expect(internals.labels).toHaveLength(0);
  });

  it('is valid until an error is set', () => {
    const internals = new FieldElement().attachInternals();

    expect(internals.willValidate).toBe(true);
    expect(internals.validity).toMatchObject({ valid: true, valueMissing: false, customError: false });
    expect([internals.validationMessage, internals.checkValidity(), internals.reportValidity()]).toEqual(['', true, true]);
  });

  it('gives the validity set, as a browser', () => {
    const internals = new FieldElement().attachInternals();
    internals.setValidity({ valueMissing: true }, 'Required');

    expect(internals.validity).toMatchObject({ valid: false, valueMissing: true, customError: false });
    expect([internals.validationMessage, internals.checkValidity(), internals.reportValidity()]).toEqual(['Required', false, false]);
    expect(() => internals.setValidity({ tooLong: true })).toThrow(TypeError);

    // The validity of another field has its flags on its prototype
    class OtherValidity {
      public get tooShort(): boolean {
        return true;
      }
    }
    internals.setValidity(new OtherValidity(), 'Short');
    expect([internals.validity.valueMissing, internals.validity.tooShort]).toEqual([false, true]);

    internals.setValidity({});
    expect([internals.validity.valid, internals.validationMessage]).toEqual([true, '']);

    internals.setValidity({ tooLong: true }, 'Long');
    internals.setValidity();
    expect(internals.checkValidity()).toBe(true);
  });

  it('changes the validity already read', () => {
    const internals = new FieldElement().attachInternals();
    const { validity } = internals;
    internals.setValidity({ customError: true }, 'Wrong');

    expect(internals.validity).toBe(validity);
    expect([validity.valid, validity.customError]).toEqual([false, true]);
    expect(new FieldElement().attachInternals().validity.valid).toBe(true);
  });

  it.each(['disabled', 'readonly'])('does not validate an element with the attribute %s', attribute => {
    const element = new FieldElement();
    const internals = element.attachInternals();
    internals.setValidity({ customError: true }, 'Wrong');
    element.setAttribute(attribute, '');

    expect([internals.willValidate, internals.validationMessage, internals.checkValidity(), internals.validity.valid]).toEqual([false, 'Wrong', true, false]);
  });

  it('refuses the members of the forms on an element that is not form-associated, as a browser', () => {
    const internals = new PlainElement().attachInternals();
    const refused = expect.objectContaining({ name: 'NotSupportedError', message: expect.stringContaining('<plain-element> is not a form-associated custom element') });

    for (const member of ['form', 'labels', 'willValidate', 'validity', 'validationMessage'] as const) {
      expect(() => internals[member]).toThrow(refused);
    }

    for (const method of ['setFormValue', 'setValidity', 'checkValidity', 'reportValidity'] as const) {
      expect(() => (internals[method] as () => unknown)()).toThrow(refused);
      expect(() => (internals[method] as () => unknown)()).toThrow(`ElementInternals.${method}:`);
    }
  });
});
