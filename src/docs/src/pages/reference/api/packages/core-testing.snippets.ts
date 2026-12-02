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
 * The snippet `cart-page.xd.component.spec.ts`, shown by the API reference of core/testing.
 */
export const PROVIDERS_SPEC: SourceFile = {
  name: 'cart-page.xd.component.spec.ts',
  lang: 'ts',
  code: `import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { provide } from '@xaendar/di';
import { afterEach, expect, it } from 'vitest';
import { CartPageComponent } from './cart-page.xd.component';
import { CartService } from './cart.service';
import { FakeCartService } from './testing/fake-cart.service';

afterEach(() => {
  destroyFixtures();
  document.body.replaceChildren();
});

it('lists the items of the cart', () => {
  // The target gives the providers before the component is mounted, so that it injects the fake
  const target = document.body.appendChild(document.createElement('div'));
  provide(target, [{ token: CartService, class: FakeCartService }]);

  const fixture = createFixture(CartPageComponent, { target });

  expect(fixture.queryAll('li')).toHaveLength(2);
});`
};
