import type { FakeElementInternals } from '@xaendar/core/testing';
import { blur, createFixture, destroyFixtures, focus, getDirective, installFakeElementInternals, setChecked, typeText } from '@xaendar/core/testing';
import { FormAssociatedDirective, FormFieldDirective } from '@xaendar/forms';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RatingFormComponent } from './rating-form.xd.component';
import { RatingInputComponent } from './rating-input.xd.component';

/**
 * Mounts the example, with the rating, its stars and the internals the fake gives it.
 */
function mount() {
  const fixture = createFixture(RatingFormComponent);
  const rating = fixture.query<RatingInputComponent>('ex-rating-input')!;
  const stars = Array.from(rating.shadowRoot!.querySelectorAll('button'));
  const internals = getDirective(rating, FormAssociatedDirective)!.internals as FakeElementInternals;
  return { fixture, rating, stars, internals, field: getDirective(rating, FormFieldDirective)! };
}

/**
 * The errors the form shows.
 */
function shownErrors(fixture: ReturnType<typeof mount>['fixture']): string[] {
  return fixture.queryAll('.error').map(error => error.textContent!.trim());
}

describe('RatingFormComponent', () => {
  let internals: Disposable;
  beforeEach(() => {
    internals = installFakeElementInternals();
  });

  afterEach(() => {
    destroyFixtures();
    internals[Symbol.dispose]();
  });

  it('shows the error of the rating once the user leaves it without choosing one', async () => {
    const { fixture, stars, field } = mount();
    expect(shownErrors(fixture)).toEqual([]);

    focus(stars[0]);
    blur();
    await fixture.whenStable();

    expect(field.untouched()).toBe(false);
    expect(field.errors().map(error => error.name)).toEqual(['rangeUnderflow']);
    expect(shownErrors(fixture)).toEqual(['Choose a rating.']);
  });

  it('gives the form the rating chosen, which then lets the form submit', async () => {
    const { fixture, stars, internals: fake, field } = mount();
    fixture.query<HTMLButtonElement>('button[type=submit]')!.click();
    await fixture.whenStable();
    expect(fixture.query('.sent')).toBeNull();

    stars[2].click();
    await fixture.whenStable();
    expect([fake.formValue, fake.validity.valid, field.pristine()]).toEqual(['3', true, false]);

    fixture.query<HTMLButtonElement>('button[type=submit]')!.click();
    await fixture.whenStable();
    expect(fixture.query('.sent')).not.toBeNull();
  });

  it('shows the error of the comment once it is too long', async () => {
    const { fixture } = mount();
    const comment = fixture.query('textarea')!;

    typeText(comment, 'Twenty-one characters');
    blur();
    await fixture.whenStable();

    expect(getDirective(comment, FormFieldDirective)!.errors().map(error => error.name)).toEqual(['tooLong']);
    expect(shownErrors(fixture)).toEqual(['At most 20 characters.']);
  });

  it('empties the rating when the form is reset', async () => {
    const { fixture, stars, internals: fake, field } = mount();
    stars[3].click();
    await fixture.whenStable();

    fixture.query<HTMLButtonElement>('button[type=reset]')!.click();
    await fixture.whenStable();

    expect([fake.formValue, field.pristine()]).toEqual([null, true]);
    expect(stars.filter(star => star.classList.contains('on'))).toEqual([]);
  });

  it('disables the rating with the fieldset, which then has no error', async () => {
    const { fixture, stars, field } = mount();

    setChecked(fixture.query<HTMLInputElement>('input[type=checkbox]')!);
    await fixture.whenStable();

    expect(stars.every(star => star.disabled)).toBe(true);
    expect([field.valid(), field.errors()]).toEqual([true, []]);
  });
});
