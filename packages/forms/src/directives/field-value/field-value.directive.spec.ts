// @vitest-environment happy-dom
import type { InputSignal } from '@xaendar/core';
import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { _defineRender, _renderDirectiveElement, _scope, _setReactiveInput, CustomDirective, CustomElement, Directive, Property, WebComponent } = await import('@xaendar/core');
const { createFixture, destroyFixtures, selectOption, setChecked, typeText, whenStable } = await import('@xaendar/core/testing');
const { signal } = await import('@xaendar/reactivity');
const { formFieldHarness } = await import('../../testing/form-field.harness');
const { FormFieldDirective } = await import('../form-field/form-field.directive');
const { FieldValueDirective } = await import('./field-value.directive');

/**
 * The signal a field is bound to, as the compiled template receives it.
 */
type Bound = { (): unknown, set(value: unknown): void };

/**
 * A field of the form.
 */
type Field = {
  /**
   * Its HTML, with its static attributes and its options.
   */
  html: string,
  /**
   * The model bound and its signal.
   */
  model: [string, Bound],
  /**
   * The listener of `input` the template adds to the field.
   */
  listener?(event: Event): void,
  /**
   * The validators of `@@formField`, applied too when they are given.
   */
  validators?: readonly unknown[],
  /**
   * What the user wrote in the field before the directive starts, as in the HTML of the server.
   */
  written?: string
};

/**
 * Writes in a field as the user does in the HTML of the server, before the directives after it start.
 */
@Directive({ selector: 'writeBefore' })
class WriteBeforeDirective extends CustomDirective<HTMLInputElement> {
  @Property('')
  public accessor text!: InputSignal<string>;

  public onInit(): void {
    this.element.value = this.text();
  }
}

/**
 * The fields the next form renders.
 */
let fields: readonly Field[] = [];

/**
 * A form rendering {@link fields}, each with `@@fieldValue`, as a compiled template does: the children of a field come
 * after its directives.
 */
@WebComponent({ selector: 'x-field-value-form', templateUrl: './x.html' })
class FieldValueForm extends CustomElement {}
_defineRender(FieldValueForm, function (this: InstanceType<typeof CustomElement>, nodeStrategy?: unknown) {
  const context = _scope(null, { size: fields.length, nodes: 5 } as never, nodeStrategy as never, this);
  const form = this.shadowRoot!.appendChild(document.createElement('form'));
  for (const { html, model: [name, bound], listener, validators, written } of fields) {
    const template = document.createElement('template');
    template.innerHTML = html;
    const source = template.content.firstElementChild!;
    const directives: unknown[] = [{
      selector: FieldValueDirective,
      attributes: [{ name, value: () => bound(), setter: _setReactiveInput }],
      events: [{ name: `${name}Change`, handler: (_context: unknown, event: CustomEvent<unknown>) => bound.set(event.detail) }]
    }];
    if (validators) {
      directives.unshift({ selector: FormFieldDirective, attributes: [{ name: 'validators', value: () => validators, setter: _setReactiveInput }] });
    }

    if (written !== undefined) {
      directives.unshift({ selector: WriteBeforeDirective, attributes: [{ name: 'text', value: () => written, setter: _setReactiveInput }] });
    }

    _renderDirectiveElement(form, context, null, {
      tagName: source.localName,
      statics: source.getAttributeNames().flatMap(attribute => [attribute, source.getAttribute(attribute)]),
      events: listener && [{ name: 'input', handler: (_context: unknown, event: Event) => listener(event) }],
      directives
    } as never);
    form.lastElementChild!.append(...source.childNodes);
  }

  return context;
});

/**
 * Mounts a form holding the fields, and gives it with their elements.
 */
async function mount(...rendered: Field[]) {
  fields = rendered;
  const fixture = createFixture(FieldValueForm);
  await whenStable();
  const form = fixture.query<HTMLFormElement>('form')!;
  return { fixture, form, elements: Array.from(form.children) as HTMLInputElement[] };
}

/**
 * Writes in a field as the user does, in one go.
 */
function write(field: HTMLInputElement, text: string, type = 'input'): void {
  field.value = text;
  field.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
}

describe('FieldValueDirective', () => {
  afterEach(() => {
    destroyFixtures();
  });

  it('keeps a text and its signal on the same value, whoever writes it', async () => {
    const name = signal('Ada');
    const seen = new Array<string>();
    const { elements: [input] } = await mount({ html: '<input value="first">', model: ['value', name as Bound], listener: () => seen.push(name()) });
    expect([input.value, input.getAttribute('value')]).toEqual(['Ada', 'first']);

    typeText(input, '!');
    expect([name(), seen]).toEqual(['Ada!', ['Ada!']]);

    name.set('');
    await whenStable();
    expect(input.value).toBe('');
  });

  it('does not write the text the user is writing, which would move the caret', async () => {
    const name = signal('');
    const { elements: [input] } = await mount({ html: '<input>', model: ['value', name as Bound] });
    const writes = vi.spyOn(input, 'value', 'set');
    write(input, 'A');
    await whenStable();
    expect(name()).toBe('A');
    expect(writes).toHaveBeenCalledTimes(1);
  });

  it('keeps what a listener of the template writes, in the field or in the signal', async () => {
    const code = signal('');
    const upper = signal('');
    const { elements: [first, second] } = await mount(
      {
        html: '<input>',
        model: ['value', code as Bound],
        listener: event => {
          const field = event.target as HTMLInputElement;
          field.value = field.value.replace(/\D/g, '');
        }
      },
      { html: '<input>', model: ['value', upper as Bound], listener: () => upper.set(upper().toUpperCase()) }
    );

    write(first, 'a1b2');
    write(second, 'ab');
    write(second, 'ab', 'change');
    await whenStable();
    expect([code(), first.value]).toEqual(['12', '12']);
    expect([upper(), second.value]).toEqual(['AB', 'AB']);
  });

  it('gives a number, null for an empty field', async () => {
    const age = signal<number | null>(36);
    const { elements: [input] } = await mount({ html: '<input type="number">', model: ['valueAsNumber', age as Bound] });
    expect(input.value).toBe('36');

    write(input, '');
    expect(age()).toBeNull();
    write(input, '1.5');
    expect(age()).toBe(1.5);

    for (const empty of [null, NaN, Infinity]) {
      age.set(2);
      await whenStable();
      age.set(empty);
      await whenStable();
      expect(input.value).toBe('');
    }
  });

  it('follows a checkbox and the radios of a group', async () => {
    const terms = signal(true);
    const plan = signal<string | null>(null);
    const { elements: [box, free, pro] } = await mount(
      { html: '<input type="checkbox">', model: ['checked', terms as Bound] },
      { html: '<input type="radio" name="plan" value="free">', model: ['value', plan as Bound] },
      { html: '<input type="radio" name="plan" value="pro">', model: ['value', plan as Bound] }
    );
    expect([box.checked, free.checked, pro.checked]).toEqual([true, false, false]);

    setChecked(box, false);
    setChecked(pro);
    await whenStable();
    expect([terms(), plan()]).toEqual([false, 'pro']);

    plan.set('free');
    await whenStable();
    expect([free.checked, pro.checked]).toEqual([true, false]);
    setChecked(pro);
    await whenStable();
    expect(plan()).toBe('pro');
  });

  it('chooses the options of a select, the ones rendered later too', async () => {
    const size = signal('m');
    const tags = signal<readonly string[]>(['b']);
    const { elements } = await mount(
      { html: '<select><option value="s">S</option><option value="m">M</option></select>', model: ['value', size as Bound] },
      { html: '<select multiple><option>a</option><option>b</option></select>', model: ['values', tags as Bound] }
    );
    const [select, multiple] = elements as unknown as HTMLSelectElement[];
    expect([select.value, multiple.options[0].selected, multiple.options[1].selected]).toEqual(['m', false, true]);

    selectOption(select, 's');
    selectOption(multiple, 'a', 'b');
    expect([size(), tags()]).toEqual(['s', ['a', 'b']]);

    size.set('l');
    await whenStable();
    select.insertAdjacentHTML('beforeend', '<option value="l">L</option>');
    await whenStable();
    expect(select.value).toBe('l');
  });

  it('gives the signal and the field their first value back with the reset of their form, unless it is cancelled', async () => {
    const name = signal('Ada');
    const { fixture, form, elements: [input] } = await mount({ html: '<input>', model: ['value', name as Bound] });
    const cancel = (event: Event) => event.preventDefault();
    write(input, 'Ada!');
    form.addEventListener('reset', cancel);
    form.dispatchEvent(new Event('reset', { bubbles: true, cancelable: true }));
    await whenStable();
    expect([name(), input.value]).toEqual(['Ada!', 'Ada!']);

    form.removeEventListener('reset', cancel);
    fixture.element.shadowRoot!.appendChild(document.createElement('form')).reset();
    await whenStable();
    expect(name()).toBe('Ada!');

    form.reset();
    await whenStable();
    expect([name(), input.value]).toEqual(['Ada', 'Ada']);
  });

  it('gives the signal what the user wrote before the hydration, then follows both', async () => {
    const name = signal('Ada');
    const age = signal<number | null>(null);
    const { elements: [input, number] } = await mount(
      { html: '<input value="Ada">', model: ['value', name as Bound], written: 'Adam' },
      { html: '<input type="number">', model: ['valueAsNumber', age as Bound], written: '40' }
    );
    expect([name(), input.value, age(), number.value]).toEqual(['Adam', 'Adam', 40, '40']);

    name.set('Grace');
    await whenStable();
    expect(input.value).toBe('Grace');
  });

  it('tells @@formField the value the code writes, and its validators can read the signal of another field', async () => {
    const password = signal('one');
    const repeated = signal('one');
    const same = (value: unknown) => value === password() ? undefined : { same: 'The passwords differ.' };
    const { elements: [, input] } = await mount(
      { html: '<input type="password">', model: ['value', password as Bound] },
      { html: '<input type="password">', model: ['value', repeated as Bound], validators: [same] }
    );
    const harness = formFieldHarness(input);
    expect(harness.valid()).toBe(true);

    password.set('two');
    await whenStable();
    expect(harness.errorNames()).toEqual(['same']);

    repeated.set('two');
    await whenStable();
    expect([harness.valid(), harness.dirty()]).toEqual([true, false]);
  });

  it('does not hear the resets while its component is out of the page, nor once destroyed', async () => {
    const name = signal('Ada');
    const { fixture, form, elements: [input] } = await mount({ html: '<input>', model: ['value', name as Bound] });
    const { element } = fixture;
    const parent = element.parentNode!;
    element.remove();
    await whenStable();
    name.set('Grace');
    form.reset();
    await whenStable();
    expect(name()).toBe('Grace');

    parent.appendChild(element);
    await whenStable();
    expect(input.value).toBe('Grace');
    form.reset();
    await whenStable();
    expect(name()).toBe('Ada');

    name.set('Grace');
    fixture.destroy();
    form.reset();
    await whenStable();
    expect(name()).toBe('Grace');
  });

  it('writes the value in the HTML on the server, where nothing is followed', () => {
    vi.stubGlobal('MutationObserver', undefined);
    fields = [{ html: '<input>', model: ['value', signal('Ada') as Bound] }];
    const html = createFixture(FieldValueForm).query('input')!.outerHTML;
    vi.unstubAllGlobals();
    expect(html).toBe('<input value="Ada">');
  });

  it('refuses, in development, a model the element does not have', async () => {
    await expect(mount({ html: '<input>', model: ['checked', signal(true) as Bound] })).rejects.toThrow('@@fieldValue on <input type="text"> takes [(value)], not [(checked)]');
  });
});
