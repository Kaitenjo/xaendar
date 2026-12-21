import { createFixture, destroyFixtures, installFakeElementInternals, whenStable } from '@xaendar/core/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { MarkDirective } from './mark.directive';
import { RefQueryComponent } from './ref-query.xd.component';

/**
 * Mounts the example in the document.
 */
function mount(): RefQueryComponent {
  return createFixture(RefQueryComponent).element;
}

describe('RefQueryComponent', () => {
  // happy-dom has no ElementInternals, which the buttons of the example set their role and state on
  let internals: Disposable;
  beforeAll(() => {
    internals = installFakeElementInternals();
  });

  afterAll(() => internals[Symbol.dispose]());

  afterEach(() => destroyFixtures());

  it('finds the field by its ref, the rows of the @for by theirs, and the directives applied to the rows', () => {
    const element = mount();
    const rows = Array.from(element.shadowRoot!.querySelectorAll('li'));

    expect(element.field()).toBe(element.shadowRoot!.querySelector('input'));
    expect(element.rows()).toEqual(rows);
    expect(element.marks()).toHaveLength(2);
    expect(element.marks().every(mark => mark instanceof MarkDirective)).toBe(true);
    expect(element.marks().map(mark => mark.element)).toEqual(rows);
  });

  it('follows the rows added to the list, and marks them through their directives', async () => {
    const element = mount();

    element.add();
    await whenStable();
    expect(element.rows().map(row => row.textContent)).toEqual(['Signals', 'Components', 'Directives']);
    expect(element.marks()).toHaveLength(3);

    element.toggleAll();
    await whenStable();
    expect(element.marked()).toBe(3);
    expect(element.rows().every(row => row.classList.contains('marked'))).toBe(true);
  });
});
