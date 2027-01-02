# `@xaendar/forms`

Form fields and validation.


### FormAssociatedDirective (host directive)

```ts
@WebComponent({ selector: 'x-rating', hostDirectives: [FormAssociatedDirective], templateUrl: './x-rating.html' })
class Rating extends CustomElement {
  @Model(0) public accessor value!: ModelSignal<number>;
  public readonly control = this.hostDirectives.get(FormAssociatedDirective)!;
  public onInit(): void {
    this.control.setValue(this.value, value => value ? String(value) : null);
    this.control.setValidators([min(1, 'Choose a rating.')], () => this.firstStar() ?? undefined);
  }
}
```

The bridge of a component with the native forms (form-associated custom elements), the part of Angular's `ControlValueAccessor` the browser needs: the component becomes a field of any `<form>` (`FormData` under its `name`, validity blocking the submission, `reset()`, `<fieldset disabled>`, `<label for>`). It declares the native form callbacks, so `@WebComponent` sets the static `formAssociated` and forwards them (no option, no flag). `setValue(signal, transform?)` (a `FormValueSource<Value>`, a `signal` or a model, and a function giving a `FormValue`): once (a second call throws; connected again, `onInit` calls it again); convert anything not `string | File | FormData | null`. `setValidators(validators, anchor?)`: the component's own constraints, as a native `required`; replaced by each call, `[]` removes them; the anchor returns `HTMLElement | undefined`, the element the browser focuses and shows the message on; without it, or once the component no longer holds that element, the host if it takes the focus (`tabindex`, `shadowRoot: { delegatesFocus: true }`), else the first element it shows taking it, slotted ones included, looked for at the `invalid` event; when nothing takes the focus the submission is blocked with no message. `disabled` (read-only signal, bind `disabled="{control.disabled()}"`), `errors` (its own), `willValidate()` (`false` while disabled or with the `readonly` attribute: no errors then, followed), `internals` (never call `attachInternals()` yourself; what it holds is not in the HTML of the server and comes with the hydration; give the component its role there in `onInit`, `internals.role = 'group'`: without one its `<label>` names a generic element), `source`, `setCustomErrors(errors)` (what `FormFieldDirective` uses, as `setCustomValidity`). Callbacks keep their native names (`formResetCallback` writes back the initial value, the signal's first one, kept when the same signal is given again after a removal, or the one of `setInitialValue(value)`, as a native `defaultValue`: call it with the data arriving after the render and with the ones just saved, `rating()!.control.setInitialValue(saved.rating)`, or render the edit form in an `@if` once its data are there, `formStateRestoreCallback` an unconverted one: a component converting its value declares its own). A component dispatches `input` and `change` when the user changes its value, as a native field does, after setting its signal: the form has the new value and validity before any listener of these events (`FormData`, `checkValidity()` in `(change)`); before another event, call `update()`, which gives them at once instead of in a microtask. Name the field `control`, never `form`: that is the property where a native field has its `<form>`. Not with `extends`.

Accessibility: the native field inside the component (the anchor, else the first `<input>`, `<select>` or `<textarea>` of the shadow root) takes the `<label>` of the component and `aria-invalid` while it has errors: write neither. Expose the two inputs of the directive for the other texts, never declare them again: `hostDirectives: [{ directive: FormAssociatedDirective, properties: ['aria-label', 'aria-description'] }]`, used as `<x-text-field aria-label="Search" aria-description="{ error() }" />`. They are written on the inner field, not on the component, and read in its template as `control.ariaLabel()` and `control.ariaDescription()` (to show the error). Inputs, so plain HTML sets the property (`field['aria-label'] = 'Search'`), the attribute is not read; not exposed, they are attributes of the component nobody reads. `aria-label` wins over the `<label>` of the page; what the component writes on its field wins over both. With a role in `internals.role` the component itself takes the name, the description (not in Safari) and the state, and its fields are left alone. The server writes none of these: a component hydrated later writes `aria-label="{ control.ariaLabel() }"` on its field itself to have the name in the HTML.

Enter in a text `<input>` inside the component submits the form as in a native field: it clicks the first submit button (a disabled one does nothing), or without one submits when the form has no other text field nor component field. Never submit the form from the component. A component using Enter for itself (choosing an option) calls `preventDefault()` on the `keydown`. The button must be native: a component as the button needs a directive calling `requestSubmit()`.

### FormFieldDirective (template directive)

```html
@import { FormFieldDirective, maxLength, required } from '@xaendar/forms'

<input #name @@formField(validators="{[required(), maxLength(20)]}") name="name" />
<x-rating #rating @@formField name="rating" />
```
```ts
@Query.ref('name', { read: FormFieldDirective })
public accessor nameControl!: QuerySignal<FormFieldDirective | null>;
```

Angular's `ngModel`/`formControl` states, validators and errors on any field: a native `<input>`/`<select>`/`<textarea>` (`NativeFormField`) or a component declaring `FormAssociatedDirective` (or a subclass of it), applied by the code using the field and read with a ref query (`read`), as `#ctrl="ngModel"`; anything else throws. Read-only signals: `untouched` (only `focusout`, as Angular's blur; a submission or `checkValidity()` does not touch it, `@@formState` touches every field, below; by hand the form keeps its own flag, set in `(submit)` with `novalidate`, then `checkValidity()` before sending: without `novalidate` no `submit` comes while a field is invalid), `pristine` (dirty from `input`/`change` of the user, even with the same value; code writes do not count; for a component, the events it dispatches itself, while the `input` of an element inside it, as a search box, counts only once the component's value changes), `valid`, `errors`, both already of the new value in the `(input)`/`(change)` listeners of the field and of the form (`{ name, message }[]`: first the field's own, the native constraints `required`/`minlength`/`type` with the browser message or the component's validators, then the ones of `validators`). Never call `setCustomValidity()` on a field with `@@formField`: each validation erases it and `errors` never has it; give the error with a validator reading a signal, or with `setErrors()`. Methods: `markAsTouched()`, `markAsPristine()` (the value stays), `setErrors(errors: readonly FormError[])`, errors no validator can find: after the others in `errors`, blocking the submission until the next `input`/`change` of the field, the reset or the next call (`[]` removes them); after an `await`, give them only if the value is still the one checked. A disabled field (its own `disabled`, a `<fieldset disabled>`) or read-only one (the `readonly` attribute, on a component too) has no errors and is `valid`, as the browser leaves it out of the validation (Angular's disabled control); a component's own `errors` are empty then. A native field's value and validity are read again at each `input`/`change`, after the reset, when a bound `value`/`checked`/`selected`, a constraint attribute (`required`, `min`, `pattern`…) or `disabled`/`readonly` changes, when code writes a property holding its value, `value`, `valueAsNumber`, `valueAsDate`, `checked`, `files` or `selectedIndex` (as `@@fieldValue`, before or after `@@formField`), when the options of a `<select>` or the text of a `<textarea>` arrive or change, or `disabled` on a `<fieldset>` holding it when the directive started, and for a radio when another radio of its group changes (what a method writes, `stepUp()` or `setRangeText()`, and an option chosen on the option itself, `option.selected = true`, are read at the next of them: dispatch an `input` after it). The opposite of each state is `!`. Reset with the form owning the field at the reset (the one holding it, the one its `form` attribute names even when rendered after it, or the one it was moved into; heard on the field's document or shadow root, so a field moved by code into another shadow root no longer hears it, unless moved with the component holding it, which is suspended and resumed: the directive then listens to the root holding the field now). On a native field the first error of `validators` goes to `setCustomValidity`; on a component to `setCustomErrors`. The browser shows the first message that is not empty, else `This value is not valid.` (an empty message would be no error for it). Components also get `:state(touched)`/`:state(dirty)` for CSS, removed when the directive stops (a directive applied again starts without them); native fields have `:user-invalid`.

### FieldValueDirective (template directive)

```html
@import { FieldValueDirective } from '@xaendar/forms'

<input @@fieldValue([(value)]="name") />
<input type="number" @@fieldValue([(valueAsNumber)]="age") />
<input type="checkbox" @@fieldValue([(checked)]="terms") />
<input type="radio" name="plan" value="free" @@fieldValue([(value)]="plan") />
<input type="radio" name="plan" value="pro" @@fieldValue([(value)]="plan") />
<select @@fieldValue([(value)]="size")>…</select>
<select multiple @@fieldValue([(values)]="tags")>…</select>
```
```ts
public readonly age = signal<number | null>(null);            // null while the field holds no number
public readonly plan = signal<'free' | 'pro' | null>(null);   // null: no radio chosen
public readonly tags = signal<readonly string[]>([]);
```

Angular's `[(ngModel)]` on a native field: keeps the field and a signal on the same value, whoever writes it, while `value="{ name() }"` writes the attribute alone. One model, named as the property of the DOM: `value` (`string`, a union of texts accepted; also the option of a `<select>`, and the radio of a group, the directive with the same signal on each), `valueAsNumber` (`number | null`: `number`, `range`, and the dates and times, in milliseconds, which also take `value`, their text), `checked` (checkbox), `values` (`string[]` or `readonly string[]`, `<select multiple>`). A signal of another type fails the build; a model the field does not have, two of them or none, a signal holding `undefined`, `type="file"` and an element that is no native field throw in development. The listeners of `(input)`/`(change)` of the template find the new value in the signal, and may correct the field (`field.value = …`) or set the signal; a custom signal whose `set` changes the value does not correct the field: do it in `(input)` or `(beforeinput)`. No write of the value the field holds: the caret stays, a number half typed (`null`) too. Options rendered later are chosen when they arrive; while none has the value the select shows none, and the signal keeps it. The form's `reset()` gives the signal the value it had when the field was rendered. Server: the value is in the HTML of an `<input>` and of a `<textarea>`; a `<select>` shows its first option until it hydrates unless the options bind `selected` too, a date bound by `valueAsNumber` is empty until then; what the user changes before the hydration goes into the signal. Alone it gives no state nor error: add `@@formField` on the same field, in either order; a validator can read the signal of another field (repeated password).

### FormStateDirective (template directive)

```html
@import { FormFieldDirective, FormStateDirective } from '@xaendar/forms'

<form #account @@formState(send="{save}")>
  <input #email @@formField name="email" type="email" required />
  @if (emailField() && !emailField()!.untouched()) { @for (error of emailField()!.errors(); track $index) { <p>{ error.message }</p> } }
  <button disabled="{ state()?.submitting() }">Save</button>
</form>
@for (error of state()?.errors() ?? []; track error.name) { <p role="alert">{ error.message }</p> }
```
```ts
@Query.ref('account', { read: FormStateDirective })
public accessor state!: QuerySignal<FormStateDirective | null>;

public readonly save = async (data: FormData): Promise<FormSendErrors | undefined> => {   // an arrow function: a method loses its `this`
  const response = await fetch('/api/accounts', { method: 'POST', body: data });
  return response.ok ? undefined : response.status === 409 ? { email: 'Already registered.' } : { account: 'Not saved, try again.' };
};
```

Angular's `ngForm` and `ngSubmit`, on a `<form>` (anything else throws in development). A submission touches every field with `@@formField`, then with a field invalid stops: the browser's message and the focus on the first one (`novalidate` on the form: the focus alone), no `(submit)` of the template. Valid, it calls `send: FormSend`, `(data: FormData, event: SubmitEvent) => FormSendErrors | undefined | void`, or a promise of it: messages by the `name` of the field (`FormSendErrors`), nothing when accepted; the submissions meanwhile are ignored, and `(submit)` runs after it. The error of a field is in the `errors()` of its `@@formField`, named `server`, until the field changes, the next submission or the reset; the ones under another name, or of a field without the directive or disabled, in `errors()` of the form, blocking nothing, until any change. The first field refused takes the focus, unless the user is changing the form already. Read-only signals: `submitting`, `pristine` (any `input`/`change` inside the form, not of a field outside tied by its `form` attribute; true again after the reset and once accepted, for the fields too, unless changed meanwhile), `errors`; no `valid`. `send` throwing is an unhandled rejection, the form as before: catch it and return an error. A reset while sending drops the answer. Empty the form once accepted with `this.state()!.element.reset()` in `send` (`event.target` is `null` after an `await`). A button with `formnovalidate` sends without validating nor touching; one with `formmethod="dialog"` closes the dialog and sends nothing, also meanwhile. Without `send` the browser submits the valid form. On the server the HTML keeps the browser's validation, and a submission before the hydration is replayed.

### Validators (functions)

```ts
required(message?), requiredTrue(message?), minLength(length, message?), maxLength(length, message?), min(limit, message?), max(limit, message?), pattern(expected, message?), email(message?)
// length, limit, expected: ValueOrGetter<number> (RegExp | string for pattern), the value or a function giving it, a signal
```

Angular's validators, exported one by one (no namespace): each returns a `FormValidator`, `(value, passes?) => FormValidityErrors | undefined`, errors by name with their message. The value of a native field: `checked` (checkbox), the `value` of the radio chosen in the group, `null` for none (radio: put the directive on each one, so that `required()` marks them all and a choice made by code is followed), a number or `null` (`number`, `range`), the `FileList` of a file field (`maxLength(3)`: three files at most; size and type read from it), the values chosen in a multiple select, else the text. Names: the `ValidityState` flags (`valueMissing`, `tooShort`, `tooLong`, `rangeUnderflow`, `rangeOverflow`, `patternMismatch`, `typeMismatch`) or your own (`{ noSundays: '…' }`, `customError` for the browser). Limits and patterns are a value or a getter followed reactively; empty values (`null`, `undefined`, an empty text, array, `FileList`, `Set` or `Map`, read by their kind: any other object is a value, a zero-byte `File` too; `minLength`/`maxLength` read the length of a text, an array or a `FileList` only) pass all but `required`; text patterns are anchored and compiled with the v flag, as the pattern attribute (an invalid one lets any value pass); `required` treats `0` and `false` as present (a rating from 0 uses `min(1)`); default messages in English, the last argument replaces them. In an application changing language in place, the list given to `@@formField` goes in a `computed`, so that the error shown follows the language: `public readonly checks = computed(() => [required(msg`Type your age.`)]);` and `validators="{ checks() }"`.

### asyncValidator (function)

```ts
asyncValidator(check: AsyncCheck, options?: AsyncValidatorOptions): FormValidator
// AsyncCheck: (value: unknown, signal: AbortSignal) => Promise<FormValidityErrors | undefined>; options: { delay = 300, message = 'Checking…' }

public readonly checks = [   // a field of the class; validators="{checks}"
  minLength(3),
  asyncValidator(async (value, signal) => {
    const response = await fetch(`/api/nicknames/${encodeURIComponent(String(value))}`, { signal });
    return response.ok ? { taken: 'This nickname is taken.' } : undefined;
  })
];
```

A validator whose answer comes later: until then the field has the error `pending` (`message`), so it is not valid and the form is not submitted; style it apart by its name. Asked once the value stays the same for `delay` ms, the value the field starts with too; another value, the field disabled or out of the page abort `signal`; an answer is kept until another value is asked, so a `<fieldset>` disabled while the form is sent asks nothing again. Last in the list: an empty value is not asked, nor one in which the field or a validator before it finds an error (the second parameter of a `FormValidator`, `passes`, is `false` then). Several fields can share it. The signals `check` reads are not followed. `check` throwing lets the value pass, as an unhandled rejection: the server checks again once the form is sent (`@@formState`). To ask once, when the user leaves the field: `setErrors()` at `(change)`. In a spec: `vi.useFakeTimers()`, type, `vi.advanceTimersByTimeAsync(300)`.

On the server receiving the form, import them from `@xaendar/forms/validators` (the validators and the types `FormValidator`, `FormValidityErrors`, `ValueOrGetter`, nothing else; `@xaendar/forms` throws in Node, `HTMLElement is not defined`): keep those of a form in a file both the template and the server import. They check the entry of the `FormData`, `required()(data.get('email'))`: a number is a text, of which `min` and `max` read the number it starts with (`12abc` is 12) and accept one with none, so add a `pattern('[0-9]+')`; a ticked checkbox is `'on'` or its `value` and an unticked one `null`, so `required()`, not `requiredTrue()`; `getAll(name)` for a multiple select or several files; a file field left empty sends a nameless `File`, which `required()` accepts; a line break of a `<textarea>` counts two characters; a forged request can hold a `File` in place of a text, which `required`, `minLength` and `maxLength` accept: check `typeof value === 'string'`.

### formFieldHarness, formHarness (`@xaendar/forms/testing`)

```ts
import { createFixture, installFakeElementInternals } from '@xaendar/core/testing';
import { formHarness } from '@xaendar/forms/testing';

beforeEach(() => { internals = installFakeElementInternals(); });   // a component field in happy-dom, before mounting

const form = formHarness(fixture.query<HTMLFormElement>('form')!);
expect(await form.submit()).toBeNull();                 // an invalid field blocked it
const name = form.field('name');                        // by name, else by selector
await name.type('Ada');
await name.blur();
expect([name.value(), name.errorNames(), name.touched(), name.dirty()]).toEqual(['Ada', [], true, true]);
expect(await form.submit()).not.toBeNull();
await form.reset();                                     // untouched and pristine again
```

The harnesses of the specs, in the secondary entry `@xaendar/forms/testing`, on the helpers of `@xaendar/core/testing` (`typeText`, `clearText`, `selectOption`, `setChecked`, `focus`, `blur`, `getDirective`, `whenStable`): plain factories whose methods act as the user does then `await whenStable()`. `formFieldHarness(element): FormFieldHarness` (throws when `@@formField` is not applied; a native field or a component declaring `FormAssociatedDirective`): `element`, `directive`, `value()` (what the validators receive: `readNativeValue` of a native field, `checked`, the `value` of the radio chosen or `null`, a number or `null`, the `FileList` of a file field, the values of a multiple select, the text; the component's source, `undefined` before `setValue`), `errors()`, `errorNames()` (compare names, never the localized messages), `valid()`, `touched()` (`!untouched()`), `dirty()` (`!pristine()`), `validationMessage()` (the field's, or the internals' of a component, `''` without), `states()` (a component's custom states, none for a native field), `type(text, { replace? })`, `clear()`, `select(...values)`, `check(checked = true)` (on the native field, else the first `input`/`textarea`, `select` or checkbox/radio of the component's shadow root; throws when there is none), `focus(): Promise<boolean>` (the field, else the first element of its shadow root that takes it), `blur()` (touches it). `formHarness(form): FormHarness`: `form`, `field(nameOrSelector)` (the first descendant with that `name`, else the first matching the selector; throws for none), `submit(): Promise<SubmitEvent | null>` (`requestSubmit()`, `null` when the validity blocked it, with `@@formState` too, whose `send` has answered only after the wait of the spec; the application's listener must `preventDefault()`, happy-dom loads the `action` otherwise), `reset()` (the form's `reset()`, then `whenStable()`, which runs the task resetting the states unless fake timers hold `setTimeout`), `valid()` (`checkValidity()`, which dispatches `invalid` and touches nothing). A component field needs `installFakeElementInternals()` in happy-dom: without internals it gives no value nor validity, blocks nothing and the reset leaves it as it is.
