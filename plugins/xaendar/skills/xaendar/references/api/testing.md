# `@xaendar/core/testing`

Helpers for specs: mounting a component (`createFixture`), waiting for its updates (`whenStable`), driving its `@defer` blocks, using it as the user does with the keyboard, the focus and the fields (`press`, `tab`, `focus`, `blur`, `activeElement`, `typeText`, `clearText`, `selectOption`, `setChecked`), reading the directives applied to an element (`getDirective`, `getDirectives`, `fixture.directive`), and fake `ElementInternals` for happy-dom (`installFakeElementInternals`).

Importing it makes the `@defer` blocks rendered from then on findable by the specs, and `whenStable` wait for the resources loading from then on. How to run and write the specs (`xd test`, services, `httpRequest()` faked with an interceptor, routes) is in the `test` skill.

### createFixture (function)

```ts
createFixture<Component extends CustomElement, const Directives extends readonly CustomDirective[] = [], const Values extends readonly unknown[] = []>(component: Constructor<Component>, options?: FixtureOptions<Component, Directives, Values>): ComponentFixture<Component>
```

Mounts the component as a parent template would, through `createComponent`: `inputs` (values, not getters) are bound to signals and set before the mount, so `onInit` reads them; `events` listeners (a `vi.fn()`) receive what it dispatches. Appended to `target`, else to a `<div>` of its own in `document.body`, removed with it. The first render is synchronous; after a change `await fixture.whenStable()`. A required input left out throws, as in `createComponent`.

### FixtureOptions (type)

```ts
FixtureOptions<Component, Directives, Values> = Pick<CreateComponentOptions<Component, Directives>, 'directives' | 'scope' | 'content'> & {
  target?: Element;                  // stays once destroyed
  inputs?: FixtureInputs<Component>; // by binding name (alias); only these can change later through setInputs
  events?: ExposableBindings<BindableEvents<Component>, ExposedEventListener>; // outputs, model change events, native events
  providers?: InjectorProvidersOf<Values>; // services of @xaendar/di replaced, as createInjector takes them
}
```

`providers` (`{ providers: [{ token: CartService, class: FakeCart }] }`): the component and everything below it (shadow roots, content, nested components, injectors given with `provideOn`) find them in place of any provider of the same token, the ones a component declares with `@Provide` included, or where nobody gives it. One value per fixture, created at the first injection as by a provider of the component (its `inject()` reads the list, then from the component up), disposed of with the fixture, never seen outside. A service of the root, or of the `providers` of a route, still injects the real ones: list it too, `[OrderService, { token: ApiClient, class: FakeApi }]`. `[...provideHttp(withInterceptors([server]))]` in the list answers the `httpRequest()`s and the `HttpClient` of the component and of everything below it, whatever the root was given; its interceptors inject from the list first. `skipSelf` from the component finds the real provider above; `self` finds the fake on the component and where a node below gives the token itself; `merge` gives the fake alone; the elements of a multiple token replace all the real ones. No initializer in the list (type error); the component's own run and get the fakes. Throws in a build for production, and when nothing imports `@xaendar/di`. `renderFixture` and `hydrateFixture` of `@xaendar/ssr/testing` take it too.

### FixtureInputs (type)

The values of the inputs by binding name, each with the type it accepts from outside (its `transform`'s); exposed inputs of host directives take any value.

### ComponentFixture (class)

```ts
class ComponentFixture<Component extends CustomElement> {
  readonly element: Component;
  query<Found extends Element = Element>(selector: string): Found | null;  // tag selectors typed as querySelector
  queryAll<Found extends Element = Element>(selector: string): Found[];
  directive<D extends CustomDirective>(selector: string, Directive: Constructor<D>): D | undefined;  // getDirective on query(selector)
  setInputs(values: FixtureInputs<Component>): void;  // throws for an input not given to createFixture
  whenStable(options?: WhenStableOptions): Promise<void>;
  destroy(): void;                                     // idempotent; also [Symbol.dispose] for `using`
}
```

`query`/`queryAll` search the shadow root (the children when the component has no template), not nested shadow roots.

### installFakeElementInternals (function)

```ts
installFakeElementInternals(): Disposable
```

Where `HTMLElement.prototype` has no `attachInternals` (happy-dom), installs one giving each custom element a fake `ElementInternals` behaving as the browser's; does nothing in a real browser (whose internals have no `formValue`/`formState`: read `new FormData(form)` there) or while another installation is in place. Explicit (never installed by the import): install before mounting, dispose after the test (`using` or `[Symbol.dispose]()` in `afterEach`), which restores the prototypes. The fake: `setFormValue(value, state = value)` kept (`formValue`, `formState`); `setValidity(flags, message, anchor)` throws a `TypeError` for a flag without message and a `NotFoundError` for an anchor outside the element's shadow-including tree; `validity` (`valid` derived), `validationMessage` (empty while valid or barred), `willValidate` (`false` with a `disabled` attribute, inside a `<fieldset disabled>` outside its first `<legend>`, or `readonly`); `checkValidity()`/`reportValidity()` dispatch a cancelable, non-bubbling `invalid`; `states` (a `Set`), `form` (closest form, or the one `form="id"` names in its tree), `labels` (an array), `shadowRoot`, `role` and ARIA properties as plain properties. Form members throw `NotSupportedError` on an element without `static formAssociated = true`; `attachInternals()` throws `NotSupportedError` on a non-custom element or the second time. Forms: `reset()` calls `formResetCallback` of the components they own after the native fields unless `reset` is cancelled; `checkValidity()`/`reportValidity()`/`requestSubmit()` include them; `disabled`/`<fieldset disabled>` changes call `formDisabledCallback` in a microtask. Not emulated: `FormData`, `form.elements`, `:state()`.

### FakeElementInternals (type)

```ts
type FakeElementInternals = ElementInternals & {
  readonly formValue: File | string | FormData | null;  // what setFormValue gave, null before
  readonly formState: File | string | FormData | null;  // its state, the value when none was given
};
```

Read through `getDirective(host, FormAssociatedDirective)!.internals as FakeElementInternals`.

### getDirective (function)

```ts
getDirective<D extends CustomDirective>(element: Element, Directive: Constructor<D>): D | undefined
```

The first directive of the class (subclasses match) applied to the element, as the queries find it: a host directive of the component the element is, else one a template, `createComponent` or `createFixture` applied; `undefined` when none, or once a directive a template applied is destroyed (the host directives of a destroyed component are still returned). Reads a directive's state without a `@Query.ref` in the component: `expect(getDirective(input, FormFieldDirective)!.errors().map(error => error.name)).toEqual(['valueMissing'])`.

### getDirectives (function)

```ts
getDirectives<D extends CustomDirective>(element: Element, Directive: Constructor<D>): D[]
```

Every directive of the class applied to the element: host directives in declaration order, then the applied ones in order; empty when none.

### destroyFixtures (function)

```ts
destroyFixtures(): void
```

Destroys every fixture not destroyed yet: call it in `afterEach`. One throwing does not stop the others; the first error is thrown at the end.

### whenStable (function)

```ts
whenStable(options?: { resources?: boolean }): Promise<void>   // WhenStableOptions
```

Resolves in a task of its own, once the effects, template updates and queries (all microtasks) ran, then waits for the `resource()`s loading and what their values update in turn, until none loads (a run superseded or aborted is not waited for; a loader that never settles keeps it waiting, in the next tests of the file too, until its component is destroyed or the resource disposed: a component removed with the DOM APIs keeps loading); fake timers do not stop it, but a loader waiting for a faked timer settles only once the clock moves (`{ resources: false }` with `vi.advanceTimersByTimeAsync()`). `{ resources: false }` waits only for the effects, to read the state a resource shows while it loads. Does not wait for modules loading (`@defer` content): use `vi.waitFor`.

### getDeferBlocks (function)

```ts
getDeferBlocks(host: Element): DeferBlockFixture[]
```

The `@defer` blocks of the template of the component of `host`, in render order, wherever they render: its shadow root, an element `@@portal` moved, another component rendering one of its templates (nested ones once rendered, destroyed ones left out).

### setDeferBlockBehavior (function)

```ts
setDeferBlockBehavior(value: 'playthrough' | 'manual'): void
```

For the blocks rendered after the call: `'playthrough'` (default) as in the browser; `'manual'` never arms their triggers, `when` or `prefetch`, the spec shows each part with `render`. Set `'playthrough'` again in `afterEach`.

### DeferBlockFixture (type)

```ts
DeferBlockFixture = { readonly state: DeferBlockState; render(state: DeferBlockState, error?: unknown): Promise<void> }
```

`state` is the part shown. `render` shows a part at once, stopping the triggers and the times: `'complete'` awaits the modules of the content, `'error'` passes the error to the `@error`; it rejects when the block declares no such part or is destroyed (its component removed), and shows nothing when the block is destroyed while the modules load.

### DeferBlockState (type)

```ts
DeferBlockState = 'placeholder' | 'loading' | 'complete' | 'error'
```

### DeferBlockBehavior (type)

```ts
DeferBlockBehavior = 'playthrough' | 'manual'
```

## Keyboard, focus and input

The events of a spec are synthetic: the browser runs no default action for them, in happy-dom as in a real browser. These helpers dispatch them as the user's and run the browser's actions themselves, so a spec behaves the same in both and nothing runs twice. All synchronous: `await whenStable()` before reading the DOM.

### press (function)

```ts
press(keys: string, target?: Element, options?: PressOptions): KeyboardEvent   // PressOptions = { repeat?: boolean }
```

Keys in the syntax of the key filters (`'enter'`, `'escape'`, `'space'`, `'shift.tab'`, `'arrowright'`, `'control.shift.z'`, `'code.keya'`, `'a'`; `'A'` holds Shift; an unknown word is sent as written). `keydown` then `keyup`, bubbling, composed and cancelable, on `target`, else the focused element (`activeElement()`), else `document.body`; `key`/`code` in the browser's case (`ArrowRight`, `' '`/`Space`, `.`/`Period`, `a`/`KeyA`, `1`/`Digit1`). Returns the `keydown` (`defaultPrevented`). Unprevented and without Control/Alt/Meta: Tab/Shift+Tab move the focus (as `tab`); Enter clicks a `<button>`, `<a href>` or input button, and in a single-line field of a form clicks the default submit button, or calls `requestSubmit()` when the field is the only one of its kind, after a `keypress` that prevents both when prevented (a component field of `@xaendar/forms` submits its form at it, in a task: `await whenStable()`); Space clicks a button, checkbox or radio after an unprevented `keyup`. The `keyup` goes to the element focused after the `keydown` when the focus moved. Not emulated: arrows in radio groups and `<select>`, characters typed (`typeText`), Escape closing `<dialog>`, browser shortcuts. Throws for a text naming no key or an unknown modifier.

### tab (function)

```ts
tab(options?: TabOptions): Element | null   // TabOptions = { shift?: boolean }
```

`press('tab' | 'shift.tab')` on the focused element; unprevented, the focus moves to the next (previous) element the Tab key reaches: composed tree (open shadow roots, slots), hidden/inert/disabled skipped, one radio per group. Returns the element focused now, `null` past the end (it blurs, never goes round: a missing focus trap shows). A focus trap preventing Tab at its ends and focusing the other end is exercised through its own listener. Throws when an element it reaches has a positive `tabindex`.

### focus (function)

```ts
focus(element: Element): boolean
```

Strict, like a browser (happy-dom's `element.focus()` is not): refuses an element not connected, disabled (own `disabled`, a disabled `<fieldset>`, a component's `disabled` input), in a `hidden`/`inert` element (also across shadow hosts and slots, and a light child assigned to no slot), not rendered or `visibility: hidden`, or not focusable by nature without `tabindex`. A component with `shadowRoot: { delegatesFocus: true }` (read from the root, or from the `@WebComponent` declaration since happy-dom drops the option) gives the focus to its first `autofocus` element, else its first tabbable one, and keeps it when its shadow root already holds it. Returns whether the element holds the focus once the focus listeners ran. In a real browser without document focus (`document.hasFocus()` false), `focus`/`tab` warn once: no focus events fire there.

### blur (function)

```ts
blur(element?: Element): void
```

Blurs the focused element (`blur`, `focusout`: a form field turns touched); given an element, only when it, or an element of its shadow roots, holds the focus.

### activeElement (function)

```ts
activeElement(root?: DocumentOrShadowRoot): Element | null
```

The innermost focused element through the shadow roots (`document.activeElement` gives the host); `document.body` when none.

### typeText (function)

```ts
typeText(field: HTMLInputElement | HTMLTextAreaElement, text: string, options?: TypeTextOptions): void
// TypeTextOptions = { replace?: boolean; change?: boolean }
```

Focuses the field (throws when it cannot), then per character: `keydown`, cancelable `beforeinput` (`InputEvent`, `insertText`, `data`), the character inserted at the selection (at the end for `email`/`number`; refused past `maxLength`, which applies to a `<textarea>` and the `text`/`search`/`url`/`tel`/`email`/`password` inputs only, or in a `readOnly` field, or when either event was prevented), `input` (bubbling, composed), `keyup`. `'\n'` inserts a line break in a `<textarea>` (`insertLineBreak`) and presses Enter in an `<input>`. Then `change` when the value changed, unless `change: false`. `replace: true` types over the whole value. A `number` field reads `''` until the text is a number (`-5`, `1.5` work); a date, time, month, week, colour or range is replaced by the text, written as its `value` (`2026-01-31`, `10:30`).

### clearText (function)

```ts
clearText(field: HTMLInputElement | HTMLTextAreaElement, options?: ClearTextOptions): void   // ClearTextOptions = { change?: boolean }
```

Select-all + Backspace: `keydown`, cancelable `beforeinput` (`deleteContentBackward`), value emptied, `input`, `keyup`, then `change` when it held a value.

### selectOption (function)

```ts
selectOption(select: HTMLSelectElement, ...values: string[]): void
```

Selects the options of the values, unselects the others (`multiple`), dispatches `input` and `change` when the selection changed (setting `value` dispatches nothing). Throws for a disabled `<select>` (by itself or a `<fieldset disabled>`), other than one value without `multiple`, a value naming no option or a disabled one.

### setChecked (function)

```ts
setChecked(input: HTMLInputElement, checked?: boolean): void   // checked defaults to true
```

`click()` only when the state differs (toggles, `input` + `change`; a prevented click restores it). Throws for a non-checkbox/radio, a disabled input (by itself or a `<fieldset disabled>`), or unchecking a radio.
