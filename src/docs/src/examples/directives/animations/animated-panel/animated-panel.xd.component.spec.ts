import { createFixture, destroyFixtures, installFakeElementInternals, whenStable } from '@xaendar/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnimatedPanelComponent } from './animated-panel.xd.component';

// happy-dom has no ElementInternals, where <ex-button> keeps its role
installFakeElementInternals();

/**
 * The animations started, in order, with the function finishing each one: happy-dom has no Web Animations.
 */
const animations = new Array<{ element: Element, finish: () => void }>();

/**
 * Mounts the example in the document.
 */
function mount(): AnimatedPanelComponent {
  return createFixture(AnimatedPanelComponent).element;
}

/**
 * The titles of the steps in the Shadow DOM, the ones leaving marked.
 */
const stepsOf = (element: AnimatedPanelComponent) => Array.from(element.shadowRoot!.querySelectorAll('section'))
  .map(section => `${section.querySelector('h3')!.textContent}${section.hasAttribute('inert') ? ' (leaving)' : ''}`);

describe('AnimatedPanelComponent', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    Object.assign(HTMLElement.prototype, {
      animate(this: Element) {
        const animation: { element: Element, finish: () => void } = { element: this, finish: () => undefined };
        const finished = new Promise<void>(resolve => animation.finish = resolve);
        animations.push(animation);
        return { finished };
      }
    });
  });

  afterEach(() => {
    destroyFixtures();
    animations.length = 0;
    delete (HTMLElement.prototype as Partial<Pick<HTMLElement, 'animate'>>).animate;
    vi.unstubAllGlobals();
  });

  it('slides the first step in', () => {
    const element = mount();

    expect(stepsOf(element)).toEqual(['Account']);
    expect(animations.map(animation => animation.element.querySelector('h3')!.textContent)).toEqual(['Account']);
  });

  it('keeps the step left, inert, until its animation finishes, while the next one enters', async () => {
    const element = mount();

    element.next();
    await whenStable();

    expect(stepsOf(element)).toEqual(['Account (leaving)', 'Profile']);
    animations[1].finish();
    await whenStable();

    expect(stepsOf(element)).toEqual(['Profile']);
  });

  it('removes every copy of a step left by quick changes once its animation finishes', async () => {
    const element = mount();

    element.next();
    await whenStable();
    element.next();
    await whenStable();
    element.next();
    await whenStable();

    expect(stepsOf(element)).toEqual(['Account (leaving)', 'Profile (leaving)', 'Done (leaving)', 'Account']);
    for (let i = 0; i < animations.length; i++) {
      animations[i].finish();
    }

    await whenStable();
    expect(stepsOf(element)).toEqual(['Account']);
  });
});
