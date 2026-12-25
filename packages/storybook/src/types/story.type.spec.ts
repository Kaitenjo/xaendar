import type { Aliased, CustomElement, InputSignal, ModelSignal, Output } from '@xaendar/core';
import { describe, expectTypeOf, it } from 'vitest';
import type { Meta } from './meta.type';
import type { StoryArgs } from './story-args.type';
import type { Story } from './story.type';

/**
 * A component of a project.
 */
type Card = CustomElement & {
  readonly label: InputSignal<string>;
  readonly size: InputSignal<'s' | 'l'>;
  readonly max: Aliased<InputSignal<number>, 'max-value'>;
  readonly value: ModelSignal<number>;
  readonly closed: Output<{ by: string }>;
};

describe('Story', () => {
  it('checks the inputs by the name a template binds them with', () => {
    const story: Story<Card> = { args: { label: 'Pears', size: 'l', 'max-value': 3, value: 2 } };
    // @ts-expect-error a number is no label
    const wrong: Story<Card> = { args: { label: 1 } };
    // @ts-expect-error not one of the sizes
    const other: Story<Card> = { args: { size: 'xl' } };

    expectTypeOf([story, wrong, other]).not.toBeAny();
    expectTypeOf<StoryArgs<Card>['max-value']>().toEqualTypeOf<number | undefined>();
  });

  it('types the listeners of the events, of the models and of the native ones, and accepts what a host directive exposes', () => {
    const meta: Omit<Meta<Card>, 'component'> = {
      args: {
        closed: event => expectTypeOf(event.detail).toEqualTypeOf<{ by: string }>(),
        valueChange: event => expectTypeOf(event.detail).toEqualTypeOf<number>(),
        click: event => expectTypeOf(event).toEqualTypeOf<PointerEvent>(),
        exposed: 3
      }
    };

    expectTypeOf(meta).not.toBeAny();
  });
});
