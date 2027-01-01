import type { SourceFile } from '../../../../core/sources/source-files.utils';

/**
 * The snippet `counter.xd.component.spec.ts`, shown by the API reference of core/testing.
 */
export const COUNTER_SPEC: SourceFile = {
  name: 'counter.xd.component.spec.ts',
  lang: 'ts',
  code: `import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CounterComponent } from './counter.xd.component';

describe('CounterComponent', () => {
  afterEach(() => destroyFixtures());

  it('counts from the start it is given', async () => {
    const changed = vi.fn();
    const fixture = createFixture(CounterComponent, { inputs: { start: 5 }, events: { changed } });

    fixture.query('button')!.click();
    await fixture.whenStable();

    expect(fixture.query('output')!.textContent).toBe('6');
    expect(changed).toHaveBeenCalledOnce();
  });

  it('starts again when the start changes', async () => {
    const fixture = createFixture(CounterComponent, { inputs: { start: 5 } });

    fixture.setInputs({ start: 10 });
    await fixture.whenStable();

    expect(fixture.query('output')!.textContent).toBe('10');
  });
});`
};

/**
 * The snippet `search-box.xd.component.spec.ts`, shown by the API reference of core/testing and by the Testing guide:
 * the keyboard, focus and input helpers driving a search box.
 */
export const KEYBOARD_SPEC: SourceFile = {
  name: 'search-box.xd.component.spec.ts',
  lang: 'ts',
  code: `import { activeElement, createFixture, destroyFixtures, focus, press, tab, typeText } from '@xaendar/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { SearchBoxComponent } from './search-box.xd.component';

afterEach(() => destroyFixtures());

it('searches what the user typed once Enter is pressed', async () => {
  const search = vi.fn();
  const fixture = createFixture(SearchBoxComponent, { events: { search } });

  typeText(fixture.query('input')!, 'signals');
  // Enter in the field submits its form, as in the browser
  press('enter');
  await fixture.whenStable();

  expect(search).toHaveBeenCalledOnce();
  expect(search.mock.calls[0][0].detail).toBe('signals');
});

it('clears the query on Escape, keeping the focus in the field', async () => {
  const fixture = createFixture(SearchBoxComponent);
  const input = fixture.query('input')!;
  typeText(input, 'signals');

  const event = press('escape');
  await fixture.whenStable();

  expect(event.defaultPrevented).toBe(true);
  expect(input.value).toBe('');
  expect(activeElement()).toBe(input);
});

it('moves from the field to the clear button with Tab', () => {
  const fixture = createFixture(SearchBoxComponent);
  focus(fixture.query('input')!);

  expect(tab()).toBe(fixture.query('button'));
});`
};

/**
 * The snippet `cart-page.xd.component.spec.ts`, shown by the API reference of core/testing.
 */
export const PROVIDERS_SPEC: SourceFile = {
  name: 'cart-page.xd.component.spec.ts',
  lang: 'ts',
  code: `import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { provideRoot, resetRoot } from '@xaendar/di';
import { afterEach, expect, it } from 'vitest';
import { CartPageComponent } from './cart-page.xd.component';
import { CartService } from './cart.service';
import { FakeCartService } from './testing/fake-cart.service';

afterEach(() => {
  destroyFixtures();
  // The root takes its providers once: each test gives its own
  resetRoot();
});

it('lists the items of the cart', () => {
  // The root gives the fake before the component is mounted, so that it injects it
  provideRoot([{ token: CartService, class: FakeCartService }]);

  const fixture = createFixture(CartPageComponent);

  expect(fixture.queryAll('li')).toHaveLength(2);
});`
};

/**
 * The snippet `signup.xd.component.spec.ts`, shown by the API reference of core/testing and by the Testing guide: the
 * `@@formField` of a field read in a spec, with no query of the component for it.
 */
export const DIRECTIVE_SPEC: SourceFile = {
  name: 'signup.xd.component.spec.ts',
  lang: 'ts',
  code: `import { clearText, createFixture, destroyFixtures, getDirective, typeText } from '@xaendar/core/testing';
import { FormFieldDirective } from '@xaendar/forms';
import { afterEach, expect, it } from 'vitest';
import { SignupComponent } from './signup.xd.component';

afterEach(() => destroyFixtures());

it('asks for the name once the user empties it', async () => {
  const fixture = createFixture(SignupComponent);
  // The template holds <input name="name" required @@formField />
  const name = fixture.query<HTMLInputElement>('input[name=name]')!;
  expect(fixture.directive('input[name=name]', FormFieldDirective)!.pristine()).toBe(true);

  typeText(name, 'Ada');
  clearText(name);
  await fixture.whenStable();

  const field = getDirective(name, FormFieldDirective)!;
  expect(field.pristine()).toBe(false);
  expect(field.errors().map(error => error.name)).toEqual(['valueMissing']);
});`
};

/**
 * The snippet `rating-form.xd.component.spec.ts`, shown by the API reference of core/testing: a form-associated
 * component tested in happy-dom with fake `ElementInternals`.
 */
export const FAKE_INTERNALS_SPEC: SourceFile = {
  name: 'rating-form.xd.component.spec.ts',
  lang: 'ts',
  code: `import type { FakeElementInternals } from '@xaendar/core/testing';
import { createFixture, destroyFixtures, getDirective, installFakeElementInternals } from '@xaendar/core/testing';
import { FormAssociatedDirective } from '@xaendar/forms';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { RatingFormComponent } from './rating-form.xd.component';

let internals: Disposable;
// Installed before the components attach their internals, disposed of after each test
beforeEach(() => {
  internals = installFakeElementInternals();
});

afterEach(() => {
  destroyFixtures();
  internals[Symbol.dispose]();
});

it('gives the form the rating chosen, and empties it when the form is reset', async () => {
  const fixture = createFixture(RatingFormComponent);
  const rating = fixture.query('ex-rating-input')!;
  const fake = getDirective(rating, FormAssociatedDirective)!.internals as FakeElementInternals;

  rating.shadowRoot!.querySelectorAll('button')[2].click();
  await fixture.whenStable();
  expect([fake.formValue, fake.validity.valid]).toEqual(['3', true]);

  fixture.query<HTMLFormElement>('form')!.reset();
  await fixture.whenStable();
  expect(fake.formValue).toBeNull();
});`
};

/**
 * The snippet `shop.xd.component.spec.ts`, replacing the services a component and the ones below it find, shown by the
 * API reference of core/testing and by the page tools/testing.
 */
export const FIXTURE_PROVIDERS_SPEC: SourceFile = {
  name: 'shop.xd.component.spec.ts',
  lang: 'ts',
  code: `import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiClient } from './api-client';
import { CartService } from './cart.service';
import { OrderService } from './order.service';
import { ShopComponent } from './shop.xd.component';

/**
 * A cart already holding three items.
 */
class FakeCart extends CartService {
  public override count(): number {
    return 3;
  }
}

afterEach(() => destroyFixtures());

it('shows the items of the cart', () => {
  // ShopComponent declares CartService, and so may the components it renders: they all find the fake
  const fixture = createFixture(ShopComponent, { providers: [{ token: CartService, class: FakeCart }] });

  expect(fixture.query('output')!.textContent).toBe('3');
});

it('sends the order', () => {
  const api = { send: vi.fn() };
  // OrderService, of the root, injects ApiClient: listed too, the fixture creates it with the fake
  const fixture = createFixture(ShopComponent, { providers: [OrderService, { token: ApiClient, value: api }] });

  fixture.query('button')!.click();
  expect(api.send).toHaveBeenCalledOnce();
});`
};
