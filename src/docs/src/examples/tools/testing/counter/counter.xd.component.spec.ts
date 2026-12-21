import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CounterComponent } from './counter.xd.component';

describe('CounterComponent', () => {
  afterEach(() => destroyFixtures());

  it('shows the start it is given', () => {
    const fixture = createFixture(CounterComponent, { inputs: { start: 5 } });

    // The first render is synchronous
    expect(fixture.query('output')!.textContent).toBe('5');
  });

  it('counts a click, and tells the new count', async () => {
    const changed = vi.fn();
    const fixture = createFixture(CounterComponent, { inputs: { start: 5 }, events: { changed } });

    fixture.query('button')!.click();
    // The template updates in a microtask
    await fixture.whenStable();

    expect(fixture.query('output')!.textContent).toBe('6');
    expect(changed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ detail: 6 }));
  });

  it('counts the clicks from a new start', async () => {
    const fixture = createFixture(CounterComponent, { inputs: { start: 5 } });
    fixture.query('button')!.click();

    fixture.setInputs({ start: 10 });
    await fixture.whenStable();

    expect(fixture.element.count()).toBe(11);
    expect(fixture.query('output')!.textContent).toBe('11');
  });

  it('is destroyed at the end of the block declaring it', () => {
    let element: CounterComponent;
    {
      using fixture = createFixture(CounterComponent);
      element = fixture.element;
      expect(element.isConnected).toBe(true);
    }

    expect(element.isConnected).toBe(false);
  });
});
