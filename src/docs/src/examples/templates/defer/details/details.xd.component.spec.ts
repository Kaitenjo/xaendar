import { createFixture, destroyFixtures, installFakeElementInternals, whenStable } from '@xaendar/core/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DetailsComponent } from './details.xd.component';

/**
 * Mounts the example in the document.
 */
function mount(): DetailsComponent {
  return createFixture(DetailsComponent).element;
}

describe('DetailsComponent', () => {
  // happy-dom has no ElementInternals, which the buttons of the example set their role and state on
  let internals: Disposable;
  beforeAll(() => {
    internals = installFakeElementInternals();
  });

  afterAll(() => internals[Symbol.dispose]());

  afterEach(() => destroyFixtures());

  it('shows the @placeholder until the details are requested, then the details', async () => {
    const element = mount();
    const root = element.shadowRoot!;
    await whenStable();
    expect(root.querySelector('.note')).not.toBeNull();

    element.toggle();
    await whenStable();

    expect(root.querySelector('.note')).toBeNull();
    expect(root.querySelector('.details')).not.toBeNull();
  });

  it('keeps the details once the request is withdrawn, as they are rendered once', async () => {
    const element = mount();
    element.toggle();
    await whenStable();

    element.toggle();
    await whenStable();

    expect(element.shadowRoot!.querySelector('p')!.textContent).toBe('requested: false');
    expect(element.shadowRoot!.querySelector('.details')).not.toBeNull();
  });
});
