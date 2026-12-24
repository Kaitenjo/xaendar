import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SignalEventsComponent } from './events.xd.component';

describe('SignalEventsComponent', () => {
  afterEach(() => {
    destroyFixtures();
    vi.restoreAllMocks();
  });

  it('follows the events of the window while it is in the page, removed with the DOM APIs included', async () => {
    const added = vi.spyOn(window, 'addEventListener');
    const removed = vi.spyOn(window, 'removeEventListener');
    const typesOf = (calls: readonly unknown[][]): unknown[] => calls.map(([type]) => type).filter(type => ['resize', 'online', 'offline', 'keydown'].includes(type as string)).sort();
    const fixture = createFixture(SignalEventsComponent);
    await fixture.whenStable();
    expect(typesOf(added.mock.calls)).toEqual(['keydown', 'offline', 'online', 'resize']);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }));
    await fixture.whenStable();
    expect(fixture.query('kbd')!.textContent).toBe('x');

    const parent = fixture.element.parentNode!;
    fixture.element.remove();
    await fixture.whenStable();
    expect(typesOf(removed.mock.calls)).toEqual(['keydown', 'offline', 'online', 'resize']);

    added.mockClear();
    parent.appendChild(fixture.element);
    await fixture.whenStable();
    expect(typesOf(added.mock.calls)).toEqual(['keydown', 'offline', 'online', 'resize']);
  });
});
