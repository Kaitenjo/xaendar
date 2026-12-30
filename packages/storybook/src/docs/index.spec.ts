import type { StoryContext } from 'storybook/internal/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { XaendarRenderer } from '../types/xaendar-renderer.type';
import { decorators, parameters } from './index';

const { emitTransformCode } = vi.hoisted(() => ({ emitTransformCode: vi.fn() }));

vi.mock('storybook/preview-api', () => ({ emitTransformCode, useEffect: (run: () => void) => run() }));
vi.mock('virtual:xaendar-component-descriptions', () => ({ default: {} }));
vi.stubGlobal('customElements', { getName: () => 'ui-card' });

beforeEach(() => {
  vi.clearAllMocks();
});

/**
 * Renders a story through the decorator.
 *
 * @param context - What differs from a story showing its component.
 * @returns What it renders, with the story.
 */
function decorate(context: object = {}): { result: unknown, story: object } {
  const story = { component: class { }, unmappedArgs: { value: 2 }, parameters: {}, originalStoryFn: {}, ...context };
  return { result: decorators[0]((() => 'element') as never, story as unknown as StoryContext<XaendarRenderer>), story };
}

describe('decorators', () => {
  it('writes the code of a story as a template does', () => {
    const { result, story } = decorate();

    expect(result).toBe('element');
    expect(emitTransformCode).toHaveBeenCalledExactlyOnceWith('<ui-card value="{2}" />', story);
  });

  it('leaves the code of a story without component, or whose code the file gives', () => {
    decorate({ component: undefined });
    decorate({ parameters: { docs: { source: { type: 'code' } } } });

    expect(emitTransformCode).not.toHaveBeenCalled();
  });
});

describe('parameters', () => {
  it('shows the stories in the page of the reference', () => {
    expect(parameters.docs.story.inline).toBe(true);
  });
});
