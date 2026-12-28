import type { CustomElement } from '@xaendar/core';
import type { Constructor } from '@xaendar/types';
import type { WebRenderer } from 'storybook/internal/types';

/**
 * What Storybook knows of a story of a Xaendar component: its component is a class, and it renders a node.
 */
export type XaendarRenderer = WebRenderer & {
  /**
   * The component of the story.
   */
  component: Constructor<CustomElement>;
  /**
   * What the story renders: the element of the component, or the node its own `render` returns.
   */
  storyResult: Node;
};
