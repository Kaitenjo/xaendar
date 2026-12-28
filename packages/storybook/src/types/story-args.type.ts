import type { _BindableEvents, _BindableProperties, _ExposableBindings, CustomElement } from '@xaendar/core';

/**
 * The args of a story: the inputs of the component, by the name a template binds them with, with the type they accept,
 * and the listeners of its events. A name the class does not declare is accepted with any value: a host directive may
 * expose it, which the type of the class does not tell.
 *
 * @template Component - The component of the story.
 */
export type StoryArgs<Component extends CustomElement> = _ExposableBindings<{
  [Name in keyof _BindableProperties<Component>]?: Exclude<_BindableProperties<Component>[Name], undefined> extends () => infer Value ? Value : never
} & _BindableEvents<Component>, unknown>;
