---
name: test
description: Write and run the specs of a Xaendar project with xd test (Vitest in happy-dom or in Chromium browser mode, with the Xaendar plugins and the Signal polyfill installed), and its end-to-end tests with Playwright. Use when adding, fixing or running tests of components, directives or stores, or when a spec fails with "does not seem to have a Render Function".
argument-hint: component, directive or spec file
allowed-tools: Bash(npx --no xd test*), Bash(npx --no xd build*), Read, Grep, Glob
---

# Test a Xaendar project

Arguments: `$ARGUMENTS` (what to test or which spec to fix; every spec when empty).

`xd test` runs every `*.spec.ts` of the project once (it watches only in an interactive terminal) with the plugins of `xd build`, in happy-dom (or Chromium, see Browser mode), after `loadSignals()`. It takes no file filter. The `test` options of `vite.config.ts` apply: `setupFiles` (paths from `src`) run after `loadSignals()`, `environment` replaces happy-dom (`jsdom`, once installed). Plain `vitest` cannot compile the components.

## Writing a spec

- Put `<name>.xd.component.spec.ts` next to the component and import its class: the module defines the element, and its template defines the components it imports. Use the class as a value (`instanceof`, as below): an import used only as a type (`as CounterComponent`) is dropped, the element is never defined, and `shadowRoot` is `null`.
- Mount with `createFixture` of `@xaendar/core/testing`: it binds the inputs to values the spec changes, listens to the events, and finds elements in the shadow root. The first render is synchronous; after a change (a click, `setInputs`), `await fixture.whenStable()` before reading the DOM, a query or what an effect writes:

```ts
import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CounterComponent } from './counter.xd.component';

describe('CounterComponent', () => {
  afterEach(() => destroyFixtures());

  it('counts the clicks from its start', async () => {
    const changed = vi.fn();
    const fixture = createFixture(CounterComponent, { inputs: { start: 5, label: 'Clicks' }, events: { changed } });

    fixture.query('button')!.click();
    await fixture.whenStable();

    expect(fixture.element.count()).toBe(6);
    expect(fixture.query('output')!.textContent).toBe('6');
    expect(changed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ detail: 6 }));
  });

  it('starts again when its start changes', async () => {
    const fixture = createFixture(CounterComponent, { inputs: { start: 5 } });

    fixture.setInputs({ start: 10 });
    await fixture.whenStable();

    expect(fixture.element.count()).toBe(10);
  });
});
```

- Inputs: `inputs` takes values by the name a template binds them with (the alias), typed; a required input left out throws. Only the inputs given to `createFixture` can be changed by `setInputs`: give every input the spec changes a first value.
- Outputs and model change events: a spy in `events` (`{ changed }`, `{ valueChange }`); the value is in `event.detail`. Native events too (`{ click }`).
- Drive the component through its public members (`fixture.element`: signals, methods, queries) and its DOM (`fixture.query`, `fixture.queryAll`, typed by tag or by type argument: `fixture.query<HTMLInputElement>('.name')`), with real events: `button.click()`, and the keyboard, focus and input helpers of `@xaendar/core/testing` rather than a `KeyboardEvent` dispatched by hand. Nested shadow roots are not searched: query the child's own `shadowRoot`.
- Keyboard, focus and input (all synchronous: `await fixture.whenStable()` after). The events are synthetic, which have no default action in happy-dom nor in a browser, so the helpers run the browser's themselves:
  - `press('escape')`, `press('shift.tab')`, `press('control.shift.z')`, `press('code.keya')`, `press('A')` (keys in the syntax of the key filters of templates and `@HostListener`): `keydown` then `keyup`, bubbling, composed and cancelable, on the focused element (`activeElement()`, inside shadow roots) or the one given as second argument, `key`/`code` in the browser's case (`ArrowRight`, `' '`, `KeyA`). It returns the `keydown`: `expect(press('escape').defaultPrevented).toBe(true)`. Unprevented, Tab moves the focus, Enter clicks a button/link or submits the form of a text field, Space clicks a button/checkbox/radio. Not emulated: arrows in radio groups and `<select>`, characters typed by `press`, Escape closing `<dialog>`.
  - `tab()` / `tab({ shift: true })` returns the element focused, or `null` past the end (it never goes round, so a dialog without `@@focusTrap` lets the focus escape); a positive `tabindex` throws. A focus trap is tested through its own keydown listener: `focus(last); expect(tab()).toBe(first)`.
  - `focus(element)` returns whether it took the focus, refusing what the browser refuses and happy-dom's `element.focus()` accepts (disabled, `hidden`/`inert` also across shadow hosts, not rendered, a `<div>` without `tabindex`); it follows `shadowRoot: { delegatesFocus: true }` of `@WebComponent` (happy-dom drops the option of `attachShadow`, the helper reads the declaration). `blur()` dispatches `blur`/`focusout` (a form field turns touched).
  - `typeText(input, 'Ada', { replace: true })` types character by character (`keydown`, cancelable `beforeinput`, the value at the selection within `maxLength`, on a `<textarea>` and the free-text inputs, `input`, `keyup`), then `change` (`{ change: false }` leaves it out); `clearText(input)` empties it; `'\n'` in an `<input>` presses Enter. `selectOption(select, 'it')` and `setChecked(checkbox, false)` dispatch `input` and `change`, which setting `value`/`checked` does not; they throw for what the user cannot do (disabled, also by a `<fieldset disabled>`; unchecking a radio).
- Directives: `getDirective(element, Directive)` (from `@xaendar/core/testing`) reads a directive applied to an element, a host directive of a component or one a template, `createComponent` or `createFixture` applied, subclasses matching; `undefined` when none. A spec reads `getDirective(input, FormFieldDirective)!.errors()` (or `.valid()`, `.pristine()`, `.untouched()`) after `typeText`/`blur` and `whenStable()`, without adding a `@Query.ref(..., { read: FormFieldDirective })` to the component for the test. `fixture.directive('input[name=email]', FormFieldDirective)` finds the element in the shadow root first; `getDirectives` returns every one of the class (host directives first); `getDirective(fixture.element, Directive)` reads the component's own.
- Fields applying `@@formField`: use the harnesses of `@xaendar/forms/testing` rather than reading `getDirective(…, FormFieldDirective)` and dispatching events by hand. `const form = formHarness(fixture.query<HTMLFormElement>('form')!)`: `form.field('email')` (the harness of the field of that `name`, else of the first one a selector matches; throws without `@@formField`), `await form.submit()` (`requestSubmit()`: the `SubmitEvent`, `null` when an invalid field blocked it; the component's `(submit)` must still `preventDefault()`, or happy-dom loads the `action`), `await form.reset()` (waits for the task in which the fields turn untouched and pristine), `form.valid()` (`checkValidity()`). `formFieldHarness(element)` on a native field or a component declaring `FormAssociatedDirective`: reads `value()` (what the validators receive: `checked`, a number, the values of a multiple select, the component's source), `errors()`, `errorNames()` (compare names, never messages: localized, `Constraints not satisfied` in happy-dom), `valid()`, `touched()`, `dirty()`, `validationMessage()`, `states()` (the custom states of a component: `:state()` never matches in happy-dom); acts with `type(text, { replace })`, `clear()`, `select(...values)`, `check(checked?)` (on the native field or the first fitting element of the component's shadow root, throwing when there is none), `focus()` (a component taking no focus gives it to the first element of its shadow root that takes it), `blur()` (touches it); each method awaits `whenStable()`. A component field in happy-dom needs `installFakeElementInternals()` in `beforeEach`, before mounting.
- `@@rovingFocus` and `@@focusTrap`: use the harnesses of `@xaendar/directives/testing` rather than counting `tabindex` and pressing Tab by hand. `const tabs = rovingFocusHarness(fixture.query('[role=tablist]')!)` after `await fixture.whenStable()` (throws without the directive): `tabs.items()`, `tabs.active()` (the `tabindex="0"` item), `tabs.tabStops()` (one while the group works), `await tabs.focusItem(1)`, `await tabs.press('arrowright')` (focuses the active item first when the focus is outside). `const trap = await focusTrapHarness(fixture.query('[role=dialog]')!)` resolves once the trap focused its first element: `trap.tabbables()`, `await trap.tab()`, `await trap.shiftTab()`, `await trap.focusOutside(opener)` give the element focused afterwards, `trap.holdsFocus()`. Their methods wait for `whenStable()` themselves. In happy-dom set `style.direction = 'rtl'` (not `dir`) to test the arrows of a right-to-left group.
- Services: replace them with the `providers` of `createFixture`, for the component and everything below it, also where a component declares the service itself with `@Provide`; nothing to undo after the test:

```ts
const fixture = createFixture(ShopComponent, { providers: [{ token: CartService, class: FakeCartService }] });
```

  A service of the root, or of the `providers` of a route, is outside the fixture and injects the real ones: list it too, `providers: [OrderService, { token: ApiClient, class: FakeApi }]`. What the whole document shares goes to the root before mounting; `provideRoot` takes its providers once, so `resetRoot()` after each test:

```ts
afterEach(() => resetRoot());

provideRoot([{ token: CartService, class: FakeCartService }]);
const fixture = createFixture(CartPageComponent);
```

  `resetRoot()` forgets the values of the root without disposing of them: call `disposeProviders(document)` first when they hold a timer or a connection.
- `httpRequest()` and `HttpClient`: fake the server with an interceptor answering without calling `next`, given to the root before mounting, or to one fixture, `createFixture(UserCardComponent, { inputs: { userId: '1' }, providers: [...provideHttp(withInterceptors([server]))] })`, for the component and everything below it alone (a service of the root still uses the root's: list it too); nothing else is mocked and no request leaves the spec. A status out of 200-299 rejects with an `HttpError`, as in the browser:

```ts
const server = vi.fn<HttpInterceptor>(async request => {
  const { pathname } = new URL(request.url);   // resolved against the address of the document
  return pathname === '/api/users/1' ? new Response(JSON.stringify({ id: '1', name: 'Ada' })) : new Response(null, { status: 404 });
});

beforeEach(() => provideRoot([...provideHttp(withInterceptors([server]))]));
afterEach(() => { destroyFixtures(); resetRoot(); server.mockClear(); });
```
- `afterEach(() => destroyFixtures())` destroys every fixture: `onDestroy` runs and the effects are disposed. `using fixture = createFixture(…)` destroys it at the end of the block instead.
- A component mounted by tag (`document.body.append(document.createElement('app-counter'))`) keeps the defaults of its inputs, since attributes never reach inputs: use it only for components without inputs, and `await whenStable()` (exported by `@xaendar/core/testing`) after a change.
- A directive is tested through a host component written for the spec next to it, whose template applies it (`createFixture(HostComponent)`), or applied by the `directives` option of `createFixture` to a component (`directives: [{ directive: TooltipDirective, properties: [{ text: () => 'Hi' }] }]`); read the instance with `getDirective(fixture.element, TooltipDirective)`, or `fixture.directive(selector, TooltipDirective)` for an element of the host's template.
- A store is tested by calling its functions and reading its signals; effects that read it need `await whenStable()`. Its state survives between tests: reset it in `afterEach`.
- `resource()`: `await fixture.whenStable()` waits for the resources loading too, and for what their values update, so the spec reads the loaded data (fake the fetch with `vi.fn()` or a `provideRoot` double returning a promise). To read the loading state, `await fixture.whenStable({ resources: false })`, or give a loader a promise the spec settles (`Promise.withResolvers()`); a loader that never settles keeps `whenStable()` waiting, in the next tests of the file too: settle what the spec gave the loader, and destroy the components (`destroyFixtures()` in `afterEach`; `replaceChildren()` only suspends them, and their resources keep loading). Under fake timers, a loader waiting for a timer settles only once the spec moves the clock: `await fixture.whenStable({ resources: false })`, then `await vi.advanceTimersByTimeAsync(300)`. An `@await` shows its `@loading` after `whenStable({ resources: false })` and its content (or `@error`) after `whenStable()`; an error without `@error` is thrown again in a microtask, as an uncaught error Vitest reports as failing the run: give the block an `@error` in what the spec renders.
- `afterEach(() => document.body.replaceChildren())` only suspends the components mounted by tag (a removal with the DOM APIs: `onDisconnect` runs, not `onDestroy`): to test `onDestroy`, mount with `createFixture` and call `fixture.destroy()`. Removing then appending the element tests the suspension and the resumption (`onDisconnect`, `onConnect`, state kept).
- Never import the `_`-prefixed helpers of `@xaendar/core` (`_Context`, `_setExpressionProperty`): they are the API of the compiled templates.
- happy-dom computes no layout (`offsetWidth`, `getBoundingClientRect` are 0: define them on the element with `Object.defineProperty`) and has no `ElementInternals`: call `installFakeElementInternals()` (from `@xaendar/core/testing`) before mounting and dispose of it after the test, never a hand-written `attachInternals` stub:

```ts
let internals: Disposable;
beforeEach(() => { internals = installFakeElementInternals(); });
afterEach(() => { destroyFixtures(); internals[Symbol.dispose](); });

it('gives the form the rating chosen', async () => {
  const fixture = createFixture(RatingFormComponent);
  const rating = fixture.query('ex-rating-input')!;
  rating.shadowRoot!.querySelectorAll('button')[2].click();
  await fixture.whenStable();
  const fake = getDirective(rating, FormAssociatedDirective)!.internals as FakeElementInternals;
  expect([fake.formValue, fake.validity.valid]).toEqual(['3', true]);
});
```

  The fake behaves as the browser's: `setValidity` throws for an error without a message, `validity`/`validationMessage`/`willValidate` (barred while `disabled`, in a `<fieldset disabled>` or `readonly`), `checkValidity()`/`reportValidity()` dispatch `invalid`, `states` is a `Set`, `form`, `labels`, role and ARIA properties; form members throw on an element that is not form-associated, a second `attachInternals()` throws. `form.reset()` calls `formResetCallback` (unless the `reset` event is cancelled), `form.checkValidity()`/`requestSubmit()` include the components (an invalid one blocks the submission), a `disabled` attribute or `<fieldset disabled>` calls `formDisabledCallback` in a microtask (`await whenStable()`). Still not emulated: `FormData` and `form.elements` leave the components out (read `formValue`), `:state()` never matches (read `states`), and the native fields of a `<fieldset disabled>` stay validated, with the errors a browser removes (set `disabled` on the field, or run the spec in Chromium). It installs nothing in a real browser.
- Routes: `using app = await startRouter(routes, { url: '/account', features: [withGuards()], providers: [{ token: Session, value: double }] })` (from `@xaendar/router/testing`) starts the router as the application does, with an outlet in `body`: then `await app.navigate('/x')`, `await app.back()`, `app.page()` (the page element), `app.router`. A guard or a preload alone is a plain function: `guard(guardContext({ url: '/account', inject }))`, `preload(guardContext({ params: { id: '1' } }), preloadParent({ user }))` (the second argument is what the routes above preloaded). Add `expect(checkRoutes(routes).map(problem => problem.message)).toEqual([])` to the spec of the table, and `checkLinks(routes, targets)` for the targets computed or redirected to.
- By hand, happy-dom has no Navigation API, which `@xaendar/router` needs: `using navigation = installFakeNavigation('http://localhost/users/1')` (from `@xaendar/router/testing`) before `await provideRoot(provideRouter(routes, withGuards()))` (the features of the application: `withGuards()` as soon as a route declares a guard or a redirect, `withPreloads()` as soon as one declares a preload), then `router.navigate()`, and `await navigation.traverse(0).finished` for the back button; `afterEach(() => { disposeProviders(document); resetRoot(); })`. The fake never changes `location` and a click on a link navigates nowhere; `navigation.scrolls` and `navigation.intercepted` tell how the router scrolled and intercepted.
- happy-dom calls no lifecycle callback of a customized built-in element (`<button is="copy-button">`, `extends` of `@WebComponent`) and upgrades none it parses from HTML: create it with `document.createElement('button', { is: 'copy-button' })`, insert it, then call its `connectedCallback()` (and `disconnectedCallback()` after removing it) through a cast, as a browser would.
- `@defer` blocks: their triggers are armed once the template holding them is rendered, so `await fixture.whenStable()` after mounting before firing one (`click()`, `dispatchEvent(new Event('mouseover', { bubbles: true }))`); the content waits for its modules (`vi.waitFor`). To show each part without triggers, import `@xaendar/core/testing`:

```ts
import { createFixture, destroyFixtures, getDeferBlocks, setDeferBlockBehavior } from '@xaendar/core/testing';

afterEach(() => {
  destroyFixtures();
  setDeferBlockBehavior('playthrough');
});

it('shows the comments', async () => {
  setDeferBlockBehavior('manual');           // before mounting: the triggers never fire
  const fixture = createFixture(BlogPostComponent);
  const [comments] = getDeferBlocks(fixture.element);  // in render order; state is 'placeholder'

  await comments.render('loading');
  await comments.render('complete');                  // waits for the modules of the content
  expect(fixture.query('app-comment-list')).not.toBeNull();
});
```

  `render('error', error)` shows the `@error` with that error; a part the block does not declare rejects.
- Server rendering (only in a project with `ssr`, where `xd test` compiles every component for the browser and for the server; elsewhere `renderToString` rejects, `has no template compiled for the server`): a spec of the `node` environment, `// @vitest-environment node` on its first line, runs with the server DOM; `renderFixture(Component, inputs, options)` of `@xaendar/ssr/testing` gives `html` (no event contract), `markup()` (no block comments), `page` (status, title, head) and `warnings`.

```ts
// @vitest-environment node
import { renderFixture } from '@xaendar/ssr/testing';

it('renders the card on the server', async () => {
  const { markup, warnings } = await renderFixture(UserCardComponent, { name: 'Ada' });
  expect(markup()).toContain('<h2>Ada</h2>');
  expect(warnings).toEqual([]);
});
```

- Hydration (happy-dom spec of an `ssr` project): `await hydrateFixture(Component, inputs, { state })` renders on the server, hydrates in the document and rejects on any difference, in one error listing them (hydration warning, node created or removed, text or attribute written again, error; a `@client`, or a `@defer` whose trigger fires, replacing its `@placeholder` is none); `{ mismatches: 'report' }` resolves with them in `fixture.report` for a difference on purpose (the clock). The fixture is a `ComponentFixture` (`query`, `whenStable`, `destroyFixtures`), but `setInputs` throws: assign `fixture.element.x`. `hydrateHtml(html)` hydrates HTML a `node` spec saved with `toMatchFileSnapshot` (imported `?raw`): import the component class as a value or it rejects (not defined). Delayed hydration (`@hydrate`, `ssr: { hydrate }`), event replay and router pages: `xd start` or Playwright.

## Browser mode

For layout, real `ElementInternals`, the Navigation API, customized built-ins or trusted input, run the specs in Chromium (Vitest browser mode) instead of happy-dom:

- Install `npm i -D @vitest/browser-playwright playwright`, then `npx playwright install chromium`.
- In `vite.config.ts` (`defineConfig` of `vitest/config`), at the root of `test`: `test: { browser: { enabled: true, provider: playwright(), headless: true, instances: [{ browser: 'chromium' }] } }` (`playwright` from `@vitest/browser-playwright`). Every spec then runs in the browser. Never a browser project inside `test.projects`: it gets none of the plugins `xd test` passes and cannot import a component, so happy-dom and browser specs do not mix.
- Specs stay the same (`createFixture`, `query`, `setInputs`, `await whenStable()` after a change). For trusted input use `userEvent` and `page` of `vitest/browser`: `await userEvent.click(fixture.query('button')!)`, `await page.getByRole('button', { name: 'Add one' }).click()`, `await expect.element(page.getByRole('status')).toHaveTextContent('1')`; the locators reach into open shadow roots. Drop the happy-dom workarounds (`Object.defineProperty` of sizes); `installFakeElementInternals()` installs nothing there, the same spec reading the real internals, which have no `formValue`/`formState`: read the value from `new FormData(form)` in a spec meant for both.
- `xd test` installs the global `Signal` and prepares `@xaendar/signals` for Vite itself, and keeps the errors of a template that does not compile in the terminal, off the page. Failure screenshots go to `.vitest/attachments` of the project (the `.gitignore` of `xd new` leaves `.vitest` out; add it in a project created otherwise); `@vitest/coverage-v8` works.
- End to end: Playwright (`@playwright/test`) against `xd start`, `xd preview` (port 4173, `--port`; with `ssr` after `xd prerender`, not `xd build`) or the `server.ts` of `ssr` (`npm run serve`, `PORT`, 3000), started by `webServer` with `reuseExistingServer: !process.env.CI` and `env: { BROWSER: 'none' }` (the generated `vite.config.ts` opens a browser); name the tests `*.e2e.ts`, not `*.spec.ts`. With `ssr`, listen to `page.on('console')` for `Xaendar:` hydration warnings. A test page mounting one component works only without `ssr`; there is no Playwright component-testing adapter.

## Running

1. From the project folder: `npx --no xd test 2>&1`.
2. Template errors are printed as `Xaendar:` blocks above the results (on stderr): a spec failing with `<Class> does not seem to have a Render Function`, or with a `TypeError` thrown from `virtual:xaendar-template`, has one. Grep `${CLAUDE_PLUGIN_ROOT}/skills/xaendar/references/errors/` for their text and fix them; `npx --no xd build 2>&1` also reports the type errors of the whole project.
3. Report the passed and failed specs, each failure with `file:line` and its cause, and what you fixed.
