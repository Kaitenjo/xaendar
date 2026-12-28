import type { CustomElement } from '@xaendar/core';
import type { StoryAnnotations } from 'storybook/internal/types';
import type { StoryArgs } from './story-args.type';
import type { XaendarRenderer } from './xaendar-renderer.type';

/**
 * A story: the component in one of its states.
 *
 * @template Component - The component.
 *
 * @example
 * export const Full: Story<QtyPickerComponent> = { args: { value: 10, max: 10 } };
 */
export type Story<Component extends CustomElement> = StoryAnnotations<XaendarRenderer, StoryArgs<Component>, Partial<StoryArgs<Component>>>;
