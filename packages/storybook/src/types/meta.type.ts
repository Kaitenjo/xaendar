import type { CustomElement } from '@xaendar/core';
import type { Constructor } from '@xaendar/types';
import type { ComponentAnnotations } from 'storybook/internal/types';
import type { StoryArgs } from './story-args.type';
import type { XaendarRenderer } from './xaendar-renderer.type';

/**
 * The default export of a file of stories: the component they show, and what they share.
 *
 * @template Component - The component.
 *
 * @example
 * const meta: Meta<QtyPickerComponent> = { component: QtyPickerComponent, args: { max: 10 } };
 * export default meta;
 */
export type Meta<Component extends CustomElement> = Omit<ComponentAnnotations<XaendarRenderer, StoryArgs<Component>>, 'component'> & {
  /**
   * The component the stories show.
   */
  component: Constructor<Component>;
};
