import type { FakeElementInternals } from '@xaendar/core/testing';
import { createFixture, destroyFixtures, getDirective, installFakeElementInternals, setChecked } from '@xaendar/core/testing';
import { FormAssociatedDirective } from '@xaendar/forms';
import { formHarness } from '@xaendar/forms/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RatingFormComponent } from './rating-form.xd.component';

/**
 * Mounts the example, with the harnesses of its form, of the rating and of the comment, and the stars of the rating.
 */
function mount() {
  const fixture = createFixture(RatingFormComponent);
  const form = formHarness(fixture.query<HTMLFormElement>('form')!);
  const rating = form.field('rating');
  const stars = Array.from(rating.element.shadowRoot!.querySelectorAll('button'));
  return { fixture, form, rating, comment: form.field('comment'), stars };
}

/**
 * The errors the form shows.
 */
function shownErrors(fixture: ReturnType<typeof mount>['fixture']): string[] {
  return fixture.queryAll('.error').map(error => error.textContent!.trim());
}

describe('RatingFormComponent', () => {
  let internals: Disposable;
  // Installed before the rating attaches its internals, disposed of after each test
  beforeEach(() => {
    internals = installFakeElementInternals();
  });

  afterEach(() => {
    destroyFixtures();
    internals[Symbol.dispose]();
  });

  it('shows the error of the rating once the user leaves it without choosing one', async () => {
    const { fixture, rating } = mount();
    expect(shownErrors(fixture)).toEqual([]);

    // The rating takes no focus itself: the harness focuses its first star
    expect(await rating.focus()).toBe(true);
    await rating.blur();

    expect(rating.touched()).toBe(true);
    expect(rating.errorNames()).toEqual(['rangeUnderflow']);
    expect(shownErrors(fixture)).toEqual(['Choose a rating.']);
  });

  it('gives the form the rating chosen, which then lets the form submit', async () => {
    const { fixture, form, rating, stars } = mount();
    // The browser blocks the submission while the rating is invalid
    expect(await form.submit()).toBeNull();
    expect(fixture.query('.sent')).toBeNull();

    stars[2].click();
    await fixture.whenStable();
    expect([rating.value(), rating.valid(), rating.dirty(), [...rating.states()]]).toEqual([3, true, true, ['dirty']]);

    expect(await form.submit()).not.toBeNull();
    expect(fixture.query('.sent')).not.toBeNull();
  });

  it('tells assistive technologies the group of the stars and the one chosen', async () => {
    const { fixture, rating, stars } = mount();
    const fake = getDirective(rating.element, FormAssociatedDirective)!.internals as FakeElementInternals;
    expect(fake.role).toBe('group');

    stars[2].click();
    await fixture.whenStable();

    expect(stars.map(star => star.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true', 'false', 'false']);
  });

  it('shows the error of the comment once it is too long', async () => {
    const { fixture, comment } = mount();

    await comment.type('Twenty-one characters');
    await comment.blur();

    expect(comment.errorNames()).toEqual(['tooLong']);
    expect(shownErrors(fixture)).toEqual(['At most 20 characters.']);
  });

  it('empties the rating when the form is reset', async () => {
    const { fixture, form, rating, stars } = mount();
    const fake = getDirective(rating.element, FormAssociatedDirective)!.internals as FakeElementInternals;
    stars[3].click();
    await fixture.whenStable();
    expect(fake.formValue).toBe('4');

    await form.reset();

    expect([rating.value(), rating.dirty(), fake.formValue]).toEqual([0, false, null]);
    expect(stars.filter(star => star.classList.contains('on'))).toEqual([]);
  });

  it('disables the rating with the fieldset, which then has no error', async () => {
    const { fixture, rating, stars } = mount();

    setChecked(fixture.query<HTMLInputElement>('input[type=checkbox]')!);
    await fixture.whenStable();

    expect(stars.every(star => star.disabled)).toBe(true);
    expect([rating.valid(), rating.errors()]).toEqual([true, []]);
  });
});
