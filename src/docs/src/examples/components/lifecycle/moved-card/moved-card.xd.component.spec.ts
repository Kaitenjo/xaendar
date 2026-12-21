import { createFixture, destroyFixtures, installFakeElementInternals, whenStable } from '@xaendar/core/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { CounterCardComponent } from './counter-card.xd.component';
import { log } from './moved-card.log';
import { MovedCardComponent } from './moved-card.xd.component';

/**
 * Mounts the example in the document.
 */
function mount(): MovedCardComponent {
  return createFixture(MovedCardComponent).element;
}

describe('MovedCardComponent', () => {
  // happy-dom has no ElementInternals, which the buttons of the example set their role and state on
  let internals: Disposable;
  beforeAll(() => {
    internals = installFakeElementInternals();
  });

  afterAll(() => internals[Symbol.dispose]());

  afterEach(() => {
    destroyFixtures();
    log.set([]);
    vi.useRealTimers();
  });

  it('keeps the count of the card it moves between the columns, suspending and resuming it, never rendering it again', async () => {
    const element = mount();
    await whenStable();
    const card = element.card();
    const paragraph = card.shadowRoot!.querySelector('p');
    card.increment();

    element.move();
    await whenStable();

    expect(card).toBeInstanceOf(CounterCardComponent);
    expect(card.parentElement).toBe(element.right());
    expect(card.count()).toBe(1);
    expect(card.shadowRoot!.querySelector('p')).toBe(paragraph);
    expect(log().map(line => line.text)).toEqual(['onInit', 'onDisconnect, count 1', 'onConnect, count 1']);

    element.move();
    await whenStable();
    expect(card.parentElement).toBe(element.left());
  });

  it('stops counting the seconds while the card is out of the document, and counts them again once it is inserted again', async () => {
    vi.useFakeTimers();
    const element = mount();
    await vi.advanceTimersByTimeAsync(0);
    const card = element.card();
    await vi.advanceTimersByTimeAsync(2000);
    expect(card.seconds()).toBe(2);

    element.toggle();
    expect(element.removed()).toBe(true);
    await vi.advanceTimersByTimeAsync(3000);
    expect(card.seconds()).toBe(2);

    element.toggle();
    await vi.advanceTimersByTimeAsync(1000);
    expect(element.removed()).toBe(false);
    expect(card.seconds()).toBe(3);
    expect(card.isConnected).toBe(true);
    expect(log().map(line => line.text)).not.toContain('onDestroy');

    element.clear();
    expect(log()).toEqual([]);
  });

  it('stops counting the seconds once the framework destroys the card', () => {
    const fixture = createFixture(MovedCardComponent);

    fixture.destroy();

    expect(log().map(line => line.text)).toContain('onDestroy');
  });
});
