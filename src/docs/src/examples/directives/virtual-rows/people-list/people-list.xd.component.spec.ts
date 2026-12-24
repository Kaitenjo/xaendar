import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PeopleListComponent } from './people-list.xd.component';

describe('PeopleListComponent', () => {
  afterEach(() => destroyFixtures());

  it('renders the first people only, telling how many there are', async () => {
    const fixture = createFixture(PeopleListComponent);
    await fixture.whenStable();
    const rows = fixture.queryAll('li');

    // happy-dom lays nothing out: the rows are the ones the server writes
    expect(rows).toHaveLength(20);
    expect(rows[0].textContent).toBe('Person 1');
    expect([rows[4].getAttribute('aria-posinset'), rows[4].getAttribute('aria-setsize')]).toEqual(['5', '100000']);
  });

  it('scrolls to the person written', async () => {
    const fixture = createFixture(PeopleListComponent);
    await fixture.whenStable();
    const scrollTo = vi.spyOn(fixture.element.rows, 'scrollTo');

    fixture.query<HTMLInputElement>('input')!.value = '700';
    fixture.query('form')!.dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
    expect(scrollTo).toHaveBeenCalledWith(699);
  });
});
