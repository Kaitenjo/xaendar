import { createFixture, destroyFixtures, installFakeElementInternals, whenStable } from '@xaendar/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { WidgetPanelComponent } from './widget-panel.xd.component';

// happy-dom has no ElementInternals, where <ex-button> keeps its role
installFakeElementInternals();

/**
 * Mounts the example in the document.
 */
function mount(): WidgetPanelComponent {
  return createFixture(WidgetPanelComponent).element;
}

/**
 * The cards the panel holds.
 */
function cardsOf(element: WidgetPanelComponent): Element[] {
  return Array.from(element.shadowRoot!.querySelector('.panel')!.children);
}

describe('WidgetPanelComponent', () => {
  afterEach(() => destroyFixtures());

  it('creates the card of the class inside the element of the directive, with the text of the options', async () => {
    const element = mount();
    await whenStable();

    const cards = cardsOf(element);
    expect(cards.map(card => card.localName)).toEqual(['ex-info-card']);
    expect(cards[0].shadowRoot!.textContent).toContain('Deploy finished');
  });

  it('replaces the card when the class changes', async () => {
    const element = mount();
    await whenStable();
    const info = cardsOf(element)[0];

    element.showWarning();
    await whenStable();

    expect(cardsOf(element).map(card => card.localName)).toEqual(['ex-warning-card']);
    expect(info.isConnected).toBe(false);
  });

  it('updates the text of the card without creating it again', async () => {
    const element = mount();
    await whenStable();
    const card = cardsOf(element)[0];

    element.rename();
    await whenStable();

    expect(cardsOf(element)[0]).toBe(card);
    expect(card.shadowRoot!.textContent).toContain('Deploy #1');
  });
});
