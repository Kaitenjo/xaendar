// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { _defineRender, _enableHostDirectives, _renderDirectiveElement, _scope, CustomElement, WebComponent } = await import('@xaendar/core');
const { signal } = await import('@xaendar/reactivity');
const { activeElement, createFixture, destroyFixtures, installFakeElementInternals } = await import('@xaendar/core/testing');
const { FormAssociatedDirective } = await import('../directives/form-associated/form-associated.directive');
const { FormFieldDirective } = await import('../directives/form-field/form-field.directive');
const { formFieldHarness } = await import('./form-field.harness');

// The components of this spec are not compiled by the plugin, which installs what applies their host directives
_enableHostDirectives();

/**
 * The layout of the scopes the renders written by hand create.
 */
const LAYOUT = { size: 5, nodes: 5 } as never;

/**
 * A text field rendering its `<input>` in its shadow root, required by its own validator.
 */
@WebComponent({ selector: 'x-form-field-harness-text', hostDirectives: [FormAssociatedDirective], templateUrl: './x.html' })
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
 * A rating rendering buttons in its shadow root, and no field.
 */
@WebComponent({ selector: 'x-form-field-harness-stars', hostDirectives: [FormAssociatedDirective], templateUrl: './x.html' })
class Stars extends CustomElement {
  public readonly value = signal(0);

  public onInit(): void {
    this.hostDirectives.get(FormAssociatedDirective)!.setValue(this.value, value => String(value));
  }
}
_defineRender(Stars, function (this: InstanceType<typeof CustomElement>) {
  this.shadowRoot!.innerHTML = '<span>no focus</span><button disabled>0</button><button>1</button>';
  return _scope(null, LAYOUT);
});

/**
 * A component rendering a form whose fields apply `@@formField`, as a compiled template does: native ones, the two
 * components above, and a paragraph applying none.
 */
@WebComponent({ selector: 'x-form-field-harness-profile', templateUrl: './x.html' })
class Profile extends CustomElement {
  /**
   * Whether the field `city` was valid at each `input` its listener in the template heard.
   */
  public readonly seen = new Array<boolean>();
}
_defineRender(Profile, function (this: InstanceType<typeof CustomElement>, nodeStrategy?: unknown) {
  const context = _scope(null, LAYOUT, nodeStrategy as never, this);
  const form = this.shadowRoot!.appendChild(document.createElement('form'));
  const field = (tagName: string, statics: string[]) => _renderDirectiveElement(form, context, null, { tagName, statics, directives: [{ selector: FormFieldDirective }] });
  field('input', ['name', 'name', 'required', '']);
  field('textarea', ['name', 'comment', 'maxlength', '5']);
  field('select', ['name', 'colors', 'multiple', '']);
  form.lastElementChild!.innerHTML = '<option value="red">Red</option><option value="blue">Blue</option>';
  field('input', ['name', 'terms', 'type', 'checkbox']);
  field('input', ['name', 'size', 'type', 'radio', 'value', 's']);
  field('input', ['name', 'size', 'type', 'radio', 'value', 'm']);
  field('x-form-field-harness-text', ['name', 'nick']);
  field('x-form-field-harness-stars', ['name', 'stars']);
  form.appendChild(document.createElement('p'));
  _renderDirectiveElement(form, context, null, {
    tagName: 'input',
    statics: ['name', 'city', 'required', ''],
    events: [{ name: 'input', handler: () => (this as Profile).seen.push(formFieldHarness(form.querySelector('[name=city]')!).valid()) }],
    directives: [{ selector: FormFieldDirective }]
  } as never);
  return context;
});

/**
 * Mounts the profile and gives the harness of one of its fields.
 */
function mount(selector: string) {
  const fixture = createFixture(Profile);
  return { fixture, harness: formFieldHarness(fixture.query(selector)!) };
}

describe('formFieldHarness', () => {
  let internals: Disposable;
  beforeEach(() => {
    internals = installFakeElementInternals();
  });

  afterEach(() => {
    destroyFixtures();
    internals[Symbol.dispose]();
    document.body.replaceChildren();
  });

  it('throws for an element @@formField is not applied to, naming it', () => {
    const fixture = createFixture(Profile);
    const paragraph = fixture.query('p')!;

    expect(() => formFieldHarness(paragraph)).toThrow('formFieldHarness: @@formField is not applied to <p>: give the harness the field the template applies the directive to');
    paragraph.id = 'note';
    expect(() => formFieldHarness(paragraph)).toThrow('<p id="note">');
  });

  it('types into a native field, which then is dirty, and touched once left', async () => {
    const { fixture, harness } = mount('input[name=name]');
    expect(harness.element).toBe(fixture.query('input[name=name]'));
    expect(harness.directive).toBeInstanceOf(FormFieldDirective);
    expect([harness.value(), harness.errorNames(), harness.valid()]).toEqual(['', ['valueMissing'], false]);
    expect(harness.validationMessage()).not.toBe('');

    expect(await harness.focus()).toBe(true);
    await harness.type('Ada');
    expect([harness.value(), harness.errors(), harness.valid(), harness.dirty(), harness.touched()]).toEqual(['Ada', [], true, true, false]);
    expect(harness.validationMessage()).toBe('');

    await harness.blur();
    expect(harness.touched()).toBe(true);
    // A native field has no custom state
    expect(harness.states()).toEqual(new Set());

    await harness.type('Grace', { replace: true });
    expect(harness.value()).toBe('Grace');
    await harness.clear();
    expect([harness.value(), harness.errorNames()]).toEqual(['', ['valueMissing']]);
  });

  it('gives the validity of the new value to the listeners the template adds on the field, before the directive starts', () => {
    const { fixture, harness } = mount('input[name=city]');
    const input = harness.element as HTMLInputElement;
    for (const value of ['Rome', '']) {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }

    expect((fixture.element as InstanceType<typeof Profile>).seen).toEqual([true, false]);
  });

  it('gives each radio of a group the value of the one chosen, dirty together', async () => {
    const small = mount('input[value=s]').harness;
    const medium = formFieldHarness(small.element.nextElementSibling!);
    expect([small.value(), medium.value()]).toEqual([null, null]);

    await medium.check();
    expect([small.value(), medium.value(), small.dirty(), medium.dirty()]).toEqual(['m', 'm', true, true]);
  });

  it('selects the options of a select, and checks a checkbox', async () => {
    const colors = mount('select').harness;
    await colors.select('red', 'blue');
    expect([colors.value(), colors.dirty()]).toEqual([['red', 'blue'], true]);

    const terms = formFieldHarness(colors.element.parentElement!.querySelector('input[type=checkbox]')!);
    await terms.check();
    expect(terms.value()).toBe(true);
    await terms.check(false);
    expect(terms.value()).toBe(false);
  });

  it('types into the <input> a component renders, reading its value, its message and its custom states', async () => {
    const { fixture, harness } = mount('x-form-field-harness-text');
    expect([harness.value(), harness.errorNames(), harness.validationMessage()]).toEqual(['', ['valueMissing'], 'Write something.']);

    // The component takes no focus: the harness focuses the <input> of its shadow root
    expect(await harness.focus()).toBe(true);
    expect(activeElement()).toBe(fixture.query('x-form-field-harness-text')!.shadowRoot!.querySelector('input'));
    await harness.type('Ada');
    await harness.blur();

    expect([harness.value(), harness.valid(), harness.validationMessage()]).toEqual(['Ada', true, '']);
    expect(harness.states()).toEqual(new Set(['dirty', 'touched']));
  });

  it('focuses the first element of the shadow root of a component that takes it, and tells when none does', async () => {
    const { fixture, harness } = mount('x-form-field-harness-stars');
    const stars = fixture.query('x-form-field-harness-stars')!.shadowRoot!.querySelectorAll('button');
    expect(harness.value()).toBe(0);

    expect(await harness.focus()).toBe(true);
    expect(activeElement()).toBe(stars[1]);

    stars[1].disabled = true;
    await harness.blur();
    expect(await harness.focus()).toBe(false);

    // A native field the browser does not focus has no shadow root to look into
    const comment = formFieldHarness(fixture.query('textarea')!);
    comment.element.setAttribute('disabled', '');
    expect(await comment.focus()).toBe(false);
  });

  it('throws when the field holds no element a method acts on', async () => {
    const { harness } = mount('x-form-field-harness-stars');

    await expect(harness.type('x')).rejects.toThrow('formFieldHarness: type() needs an <input> or a <textarea>: <x-form-field-harness-stars> is none, nor holds one in its shadow root');
    await expect(harness.clear()).rejects.toThrow('clear() needs an <input> or a <textarea>');
    await expect(harness.select('a')).rejects.toThrow('select() needs a <select>');
    await expect(harness.check()).rejects.toThrow('check() needs a checkbox or a radio');
    // A component without shadow root, or a native field of another kind, holds none either
    await expect(mount('select').harness.type('x')).rejects.toThrow('<select> is none');
  });

  it('reads nothing of a component without internals nor value', () => {
    internals[Symbol.dispose]();
    const { harness } = mount('x-form-field-harness-stars');

    expect([harness.validationMessage(), harness.states()]).toEqual(['', new Set()]);
  });
});
