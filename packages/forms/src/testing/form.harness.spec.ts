// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { _defineRender, _enableHostDirectives, _renderDirectiveElement, _scope, CustomElement, WebComponent } = await import('@xaendar/core');
const { signal } = await import('@xaendar/reactivity');
const { createFixture, destroyFixtures, installFakeElementInternals } = await import('@xaendar/core/testing');
const { FormAssociatedDirective } = await import('../directives/form-associated/form-associated.directive');
const { FormFieldDirective } = await import('../directives/form-field/form-field.directive');
const { formHarness } = await import('./form.harness');

// The components of this spec are not compiled by the plugin, which installs what applies their host directives
_enableHostDirectives();

/**
 * The layout of the scopes the renders written by hand create.
 */
const LAYOUT = { size: 5, nodes: 5 } as never;

/**
 * A text field rendering its `<input>` in its shadow root, required by its own validator.
 */
@WebComponent({ selector: 'x-form-harness-text', hostDirectives: [FormAssociatedDirective], templateUrl: './x.html' })
class TextField extends CustomElement {
  public readonly value = signal('');

  public onInit(): void {
    const form = this.hostDirectives.get(FormAssociatedDirective)!;
    form.setValue(this.value);
    form.setValidators([value => value ? undefined : { valueMissing: 'Write something.' }]);
  }
}
_defineRender(TextField, function (this: InstanceType<typeof CustomElement>) {
  const input = this.shadowRoot!.appendChild(document.createElement('input'));
  input.addEventListener('input', () => (this as TextField).value.set(input.value));
  return _scope(null, LAYOUT);
});

/**
 * A component rendering a form whose fields apply `@@formField`, as a compiled template does, and preventing its
 * submission, which it counts.
 */
@WebComponent({ selector: 'x-form-harness-signup', templateUrl: './x.html' })
class Signup extends CustomElement {
  public readonly submissions = signal(0);
}
_defineRender(Signup, function (this: InstanceType<typeof CustomElement>, nodeStrategy?: unknown) {
  const context = _scope(null, LAYOUT, nodeStrategy as never, this);
  const form = this.shadowRoot!.appendChild(document.createElement('form'));
  form.addEventListener('submit', event => {
    event.preventDefault();
    (this as Signup).submissions.update(count => count + 1);
  });
  const field = (tagName: string, statics: string[]) => _renderDirectiveElement(form, context, null, { tagName, statics, directives: [{ selector: FormFieldDirective }] });
  field('input', ['name', 'email', 'type', 'email', 'value', 'ada@example.com']);
  field('x-form-harness-text', ['name', 'nick', 'class', 'nick']);
  form.appendChild(document.createElement('p')).className = 'note';
  return context;
});

/**
 * Mounts the signup form and gives its harness.
 */
function mount() {
  const fixture = createFixture(Signup);
  return { fixture, harness: formHarness(fixture.query('form')!) };
}

describe('formHarness', () => {
  let internals: Disposable;
  beforeEach(() => {
    internals = installFakeElementInternals();
  });

  afterEach(() => {
    destroyFixtures();
    internals[Symbol.dispose]();
    document.body.replaceChildren();
  });

  it('gives the harness of a field by its name, else by a selector, and throws for none', () => {
    const { fixture, harness } = mount();
    expect(harness.form).toBe(fixture.query('form'));

    expect(harness.field('email').element).toBe(fixture.query('input'));
    expect(harness.field('.nick').element).toBe(fixture.query('x-form-harness-text'));
    expect(() => harness.field('phone')).toThrow('formHarness: no field of the form is named "phone" nor matches it');
    // A name that is no selector, and a name holding quotes
    expect(() => harness.field('first name')).toThrow('named "first name"');
    expect(() => harness.field('a"b')).toThrow('named "a"b"');
    // An element without @@formField
    expect(() => harness.field('.note')).toThrow('formFieldHarness: @@formField is not applied to <p>');
  });

  it('submits only once every field is valid, the component ones included', async () => {
    const { fixture, harness } = mount();
    expect(harness.valid()).toBe(false);
    expect(await harness.submit()).toBeNull();
    expect(fixture.element.submissions()).toBe(0);

    await harness.field('nick').type('Ada');
    expect(harness.valid()).toBe(true);
    const event = await harness.submit();

    expect(event).toBeInstanceOf(SubmitEvent);
    expect(event!.defaultPrevented).toBe(true);
    expect(fixture.element.submissions()).toBe(1);
  });

  it('resets the fields, which are untouched and pristine again', async () => {
    const { harness } = mount();
    const email = harness.field('email');
    await email.type('x', { replace: true });
    await email.blur();
    expect([email.value(), email.errorNames(), email.touched(), email.dirty()]).toEqual(['x', ['typeMismatch'], true, true]);

    await harness.reset();

    expect([email.value(), email.errors(), email.touched(), email.dirty()]).toEqual(['ada@example.com', [], false, false]);
  });

  it('submits, resets and checks a form with fields named as the methods doing it, as a reset button is', async () => {
    const { harness } = mount();
    const hide = (...names: string[]) => names.forEach(name => Object.defineProperty(harness.form, name, { configurable: true, value: document.createElement('button') }));
    hide('reset', 'requestSubmit', 'addEventListener', 'removeEventListener', 'querySelector', 'querySelectorAll');

    await harness.field('.nick').type('Ada');
    expect(await harness.submit()).toBeInstanceOf(SubmitEvent);
    await harness.reset();
    expect(harness.field('email').value()).toBe('ada@example.com');
    // The submission of happy-dom calls the one of the form
    hide('checkValidity');
    expect(harness.valid()).toBe(false);
  });
});
