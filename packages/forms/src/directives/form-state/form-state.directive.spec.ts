// @vitest-environment happy-dom
import type { FormSend } from '../../types/form-send.type';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { _defineRender, _enableHostDirectives, _renderDirectiveElement, _scope, _setReactiveInput, CustomElement, WebComponent } = await import('@xaendar/core');
const { createFixture, destroyFixtures, getDirective, installFakeElementInternals, typeText, whenStable } = await import('@xaendar/core/testing');
const { signal } = await import('@xaendar/reactivity');
const { required } = await import('../../utils/validators/validators.utils');
const { FormAssociatedDirective } = await import('../form-associated/form-associated.directive');
const { FormFieldDirective } = await import('../form-field/form-field.directive');
const { FormStateDirective } = await import('./form-state.directive');

// The components of this spec are not compiled by the plugin, which installs what applies their host directives
_enableHostDirectives();

/**
 * A field whose `<input>` is in its shadow root, without a value of its own.
 */
@WebComponent({ selector: 'x-form-state-field', hostDirectives: [FormAssociatedDirective], templateUrl: './x.html' })
class StateField extends CustomElement {
  public readonly value = signal('');

  public onInit(): void {
    this.hostDirectives.get(FormAssociatedDirective)!.setValue(this.value);
  }
}
_defineRender(StateField, function (this: InstanceType<typeof CustomElement>) {
  this.shadowRoot!.appendChild(document.createElement('input'));
  return _scope(null, { size: 5, nodes: 5 } as never);
});

/**
 * The form the next component renders: its tag, its attributes, what sends it, the listener of `submit` of the template,
 * and the HTML of its fields, the ones with `data-field` having `@@formField`, required when its value is `required`.
 */
type Rendered = { tag?: string, attributes?: string[], send?: FormSend, listener?(event: Event): void, html: string };
let rendered: Rendered;

/**
 * A component rendering {@link rendered}, as a compiled template does: the fields come after the directive of the form.
 */
@WebComponent({ selector: 'x-form-state', templateUrl: './x.html' })
class StateForm extends CustomElement {}
_defineRender(StateForm, function (this: InstanceType<typeof CustomElement>, nodeStrategy?: unknown) {
  const { tag = 'form', attributes = [], send, listener, html } = rendered;
  const context = _scope(null, { size: 5, nodes: 5 } as never, nodeStrategy as never, this);
  _renderDirectiveElement(this.shadowRoot! as unknown as Element, context, null, {
    tagName: tag,
    statics: attributes,
    events: listener && [{ name: 'submit', handler: (_context: unknown, event: Event) => listener(event) }],
    directives: [{ selector: FormStateDirective, attributes: [{ name: 'send', value: () => send, setter: _setReactiveInput }] }]
  } as never);
  const form = this.shadowRoot!.lastElementChild!;
  const template = document.createElement('template');
  template.innerHTML = html;
  for (const source of Array.from(template.content.children)) {
    const validators = source.getAttribute('data-field') === 'required' ? [required('Required.')] : [];
    _renderDirectiveElement(form, context, null, {
      tagName: source.localName,
      statics: source.getAttributeNames().flatMap(name => [name, source.getAttribute(name)]),
      directives: source.hasAttribute('data-field') ? [{ selector: FormFieldDirective, attributes: [{ name: 'validators', value: () => validators, setter: _setReactiveInput }] }] : []
    } as never);
    form.lastElementChild!.append(...source.childNodes);
  }

  return context;
});

/**
 * Mounts a form and gives it with its directive, and what finds a field by its name.
 */
async function mount(options: Rendered) {
  rendered = options;
  const fixture = createFixture(StateForm);
  await whenStable();
  const form = fixture.query<HTMLFormElement>('form')!;
  const find = (name: string) => fixture.query<HTMLInputElement>(`[name="${name}"]`)!;
  return { fixture, form, state: getDirective(form, FormStateDirective)!, find, field: (name: string) => getDirective(find(name), FormFieldDirective)! };
}

/**
 * Submits a form as a button does, and tells whether the browser would go on with it: happy-dom asks nothing of the
 * validity when an event is dispatched, as a browser for a form with `novalidate`.
 */
function submit(form: HTMLFormElement, submitter: HTMLElement | null = null): boolean {
  return form.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter }));
}

/**
 * An answer the spec gives when it wants.
 */
function answer<T>() {
  return Promise.withResolvers<T>();
}

describe('FormStateDirective', () => {
  let internals: Disposable;
  beforeEach(() => {
    internals = installFakeElementInternals();
  });

  afterEach(() => {
    destroyFixtures();
    internals[Symbol.dispose]();
  });

  it('stops a form with an invalid field, touching every field, the browser showing its message', async () => {
    const send = vi.fn();
    const listener = vi.fn();
    const { form, state, field } = await mount({ send, listener, html: '<input name="email" data-field="required"><input name="nick" data-field>' });
    const report = vi.spyOn(form, 'reportValidity');
    expect(field('email').untouched()).toBe(true);

    expect(submit(form)).toBe(false);
    expect([field('email').untouched(), field('nick').untouched()]).toEqual([false, false]);
    expect([report.mock.calls.length, send.mock.calls.length, listener.mock.calls.length]).toEqual([1, 0, 0]);
    expect([state.submitting(), state.pristine()]).toEqual([false, true]);
  });

  it('only moves the focus to the first invalid field of a form with novalidate', async () => {
    const { fixture, form, field, find } = await mount({ attributes: ['novalidate', ''], html: '<fieldset></fieldset><input name="email" data-field="required">' });
    const report = vi.spyOn(form, 'reportValidity');
    expect(submit(form)).toBe(false);
    expect([report.mock.calls.length, fixture.element.shadowRoot!.activeElement, field('email').untouched()]).toEqual([0, find('email'), false]);

    typeText(find('email'), 'a');
    expect(submit(form)).toBe(true);
  });

  it('moves the focus inside a component, or to the component taking it', async () => {
    const { fixture, form, find } = await mount({
      attributes: ['novalidate', ''],
      send: data => data.get('email') === 'b' ? { nick: 'Taken.' } : { inner: 'Wrong.' },
      html: '<input name="email" value="a"><x-form-state-field name="inner" data-field></x-form-state-field><x-form-state-field name="nick" tabindex="0" data-field></x-form-state-field>'
    });
    vi.spyOn(find('inner').shadowRoot!.querySelector('input')!, 'checkVisibility').mockReturnValue(true);
    submit(form);
    await whenStable();
    expect(find('inner').shadowRoot!.activeElement?.localName).toBe('input');

    find('email').value = 'b';
    submit(form);
    await whenStable();
    expect(fixture.element.shadowRoot!.activeElement).toBe(find('nick'));
  });

  it('sends the values once, with the button, and lets the listeners of the template run', async () => {
    const { promise, resolve } = answer<undefined>();
    const send = vi.fn((_data: FormData, _event: SubmitEvent) => promise);
    const listener = vi.fn();
    const { form, state, find, field } = await mount({ send, listener, html: '<input name="email" data-field="required"><button name="kind" value="full">Send</button>' });
    typeText(find('email'), 'a');
    expect([state.pristine(), field('email').pristine()]).toEqual([false, false]);

    expect(submit(form, find('kind'))).toBe(false);
    expect([state.submitting(), listener.mock.calls.length]).toEqual([true, 1]);
    expect(Array.from(send.mock.calls[0][0])).toEqual([['email', 'a'], ['kind', 'full']]);
    expect(send.mock.calls[0][1].type).toBe('submit');

    form.requestSubmit();
    expect([send.mock.calls.length, listener.mock.calls.length]).toEqual([1, 1]);

    resolve(undefined);
    await whenStable();
    expect([state.submitting(), state.pristine(), field('email').pristine(), field('email').untouched(), find('email').value]).toEqual([false, true, true, false, 'a']);
  });

  it('gives the errors to the fields they name, the others to the form, until the next submission', async () => {
    let errors: Record<string, string | undefined> = { email: 'Taken.', plan: 'Gone.', login: 'Refused.', plain: 'No directive.', locked: 'Locked.', none: undefined };
    const { fixture, form, state, find, field } = await mount({
      send: () => errors,
      html: '<input name="email" value="a" data-field><input type="radio" name="plan" value="x" checked data-field><input type="radio" name="plan" value="y" data-field><input name="plain"><input name="locked" disabled data-field><input name="other" data-field>'
    });
    const report = vi.spyOn(form, 'reportValidity');
    submit(form);
    await whenStable();
    expect(field('email').errors()).toEqual([{ name: 'server', message: 'Taken.' }]);
    expect(fixture.queryAll('[name="plan"]').map(radio => getDirective(radio, FormFieldDirective)!.errors()[0].message)).toEqual(['Gone.', 'Gone.']);
    expect(state.errors()).toEqual([{ name: 'login', message: 'Refused.' }, { name: 'plain', message: 'No directive.' }, { name: 'locked', message: 'Locked.' }]);
    expect([form.checkValidity(), state.pristine(), report.mock.calls.length]).toEqual([false, true, 2]);

    // Nothing was changed: the server decides again
    errors = { login: 'Again.' };
    submit(form);
    expect([field('email').valid(), state.errors()]).toEqual([true, []]);
    await whenStable();
    expect([state.errors(), report.mock.calls.length]).toEqual([[{ name: 'login', message: 'Again.' }], 3]);

    typeText(find('other'), 'b');
    expect([state.errors(), state.pristine()]).toEqual([[], false]);
  });

  it('leaves the focus and the states to the user changing the form while it is sent', async () => {
    let { promise, resolve } = answer<Record<string, string> | undefined>();
    const { form, state, find, field } = await mount({ send: () => promise, html: '<input name="email" value="a" data-field><input name="nick" data-field>' });
    const report = vi.spyOn(form, 'reportValidity');
    submit(form);
    typeText(find('nick'), 'b');
    resolve({ email: 'Taken.' });
    await whenStable();
    expect([field('email').errors().length, report.mock.calls.length]).toEqual([1, 1]);

    ({ promise, resolve } = answer<Record<string, string> | undefined>());
    submit(form);
    typeText(find('nick'), 'c');
    resolve(undefined);
    await whenStable();
    expect([state.submitting(), state.pristine(), field('nick').pristine()]).toEqual([false, false, false]);
  });

  it('touches no field for a button skipping the validation, but the ones refused, whose message the browser does not show', async () => {
    const { fixture, form, find, field } = await mount({ send: () => ({ slug: 'Taken.' }), html: '<input name="title" data-field="required"><input name="slug" data-field><button name="draft" formnovalidate>Draft</button>' });
    const report = vi.spyOn(form, 'reportValidity');
    submit(form, find('draft'));
    await whenStable();
    expect([field('title').untouched(), field('slug').untouched(), report.mock.calls.length, fixture.element.shadowRoot!.activeElement]).toEqual([true, false, 0, find('slug')]);
  });

  it('sends nothing for a button closing the dialog, also while the form is being sent', async () => {
    const send = vi.fn(() => new Promise<undefined>(() => { /* No answer */ }));
    const { form, find } = await mount({ send, html: '<input name="email"><button name="cancel" formmethod="dialog" formnovalidate>Cancel</button>' });
    expect(submit(form, find('cancel'))).toBe(true);
    expect(send).not.toHaveBeenCalled();

    submit(form);
    expect(submit(form, find('cancel'))).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('leaves a valid form without send to the browser', async () => {
    const { form, state } = await mount({ html: '<input name="email">' });
    expect([submit(form), state.submitting()]).toEqual([true, false]);
  });

  it('can be sent again when send throws, the error being the one of the page', async () => {
    const onRejection = vi.fn();
    process.on('unhandledRejection', onRejection);
    const { form, state, find } = await mount({
      send: () => {
        throw new Error('down');
      },
      html: '<input name="email">'
    });
    typeText(find('email'), 'a');
    submit(form);
    await whenStable();
    process.off('unhandledRejection', onRejection);
    expect([state.submitting(), state.pristine(), state.errors(), onRejection.mock.calls[0][0].message]).toEqual([false, false, [], 'down']);
  });

  it('is pristine and without errors after the reset, which drops the answer still to come, unless cancelled', async () => {
    let { promise, resolve } = answer<Record<string, string> | undefined>();
    const { form, state, find, field } = await mount({ send: () => promise, html: '<input name="email" data-field>' });
    typeText(find('email'), 'a');
    form.addEventListener('reset', event => event.preventDefault(), { once: true });
    form.dispatchEvent(new Event('reset', { cancelable: true }));
    find('email').dispatchEvent(new Event('reset', { bubbles: true }));
    await whenStable();
    expect(state.pristine()).toBe(false);

    submit(form);
    form.reset();
    await whenStable();
    expect([state.pristine(), state.submitting()]).toEqual([true, true]);
    resolve({ email: 'Taken.', login: 'Refused.' });
    await whenStable();
    expect([state.submitting(), state.errors(), field('email').errors()]).toEqual([false, [], []]);

    ({ promise, resolve } = answer<Record<string, string> | undefined>());
    submit(form);
    form.reset();
    await whenStable();
    typeText(find('email'), 'b');
    resolve(undefined);
    await whenStable();
    expect(state.pristine()).toBe(false);
  });

  it('takes the submit of the form alone, not the event an element inside it dispatches', async () => {
    const send = vi.fn();
    const { find } = await mount({ send, html: '<input name="email">' });
    expect(find('email').dispatchEvent(new Event('submit', { cancelable: true }))).toBe(true);
    expect(send).not.toHaveBeenCalled();
  });

  it('works on a form whose fields hide its members', async () => {
    const send = vi.fn((_data: FormData) => ({ elements: 'Wrong.' }));
    const { form, state } = await mount({ send, html: '<input name="elements" value="1"><input name="reportValidity"><input name="setAttribute"><input name="localName">' });
    HTMLFormElement.prototype.requestSubmit.call(form);
    await whenStable();
    expect([send.mock.calls.length, state.errors().length]).toEqual([1, 1]);
  });

  it('gives the form its own validation back when it is destroyed', async () => {
    const { form, state } = await mount({ html: '' });
    expect(form.hasAttribute('novalidate')).toBe(true);
    state.onDestroy();
    expect(form.hasAttribute('novalidate')).toBe(false);

    const { form: silent, state: other } = await mount({ attributes: ['novalidate', ''], html: '' });
    other.onDestroy();
    expect(silent.hasAttribute('novalidate')).toBe(true);
  });

  it('refuses an element that is no form', async () => {
    rendered = { tag: 'div', html: '' };
    expect(() => createFixture(StateForm)).toThrow('FormStateDirective is applied to <div>: it works on a <form>');
  });
});
