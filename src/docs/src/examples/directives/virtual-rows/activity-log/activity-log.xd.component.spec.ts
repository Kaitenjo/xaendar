import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActivityLogComponent } from './activity-log.xd.component';

describe('ActivityLogComponent', () => {
  afterEach(() => destroyFixtures());

  it('adds a message and scrolls to it', async () => {
    const fixture = createFixture(ActivityLogComponent);
    await fixture.whenStable();
    const scrollTo = vi.spyOn(fixture.element.rows, 'scrollTo');

    fixture.query<HTMLButtonElement>('button')!.click();
    expect(fixture.element.rows.total()).toBe(5001);
    expect(scrollTo).toHaveBeenCalledWith(5000, { block: 'end' });
  });
});
