import { createFixture, destroyFixtures, installFakeElementInternals, whenStable } from '@xaendar/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SharedColorComponent } from './shared-color.xd.component';

// happy-dom has no ElementInternals, where <ex-button> keeps its role
installFakeElementInternals();

/**
 * The names the document reads from the elements of the component, for its view transitions.
 */
const namesOf = (element: SharedColorComponent) => Array.from(element.shadowRoot!.querySelectorAll<HTMLElement>('[part~="xd-shared-element"]'))
  .map(({ style }) => style.getPropertyValue('--xd-shared-element'));

describe('SharedColorComponent', () => {
  afterEach(() => {
    destroyFixtures();
    Reflect.deleteProperty(document, 'startViewTransition');
  });

  it('names each color of the palette, and gives its name to the detail of the one opened', async () => {
    const { element } = createFixture(SharedColorComponent);
    expect(namesOf(element)).toEqual(['color-tomato', 'color-orchid', 'color-seagreen', 'color-steelblue']);

    element.open('orchid');
    await whenStable();
    expect(namesOf(element)).toEqual(['color-orchid']);

    element.open(null);
    await whenStable();
    expect(namesOf(element)).toHaveLength(4);
  });

  it('changes the view inside a view transition, where the browser has them', async () => {
    const startViewTransition = vi.fn((update: () => void) => update());
    Object.assign(document, { startViewTransition });
    const { element } = createFixture(SharedColorComponent);

    element.open('tomato');
    await whenStable();

    expect(startViewTransition).toHaveBeenCalledOnce();
    expect(namesOf(element)).toEqual(['color-tomato']);
  });
});
