import { SourceType } from 'storybook/internal/docs-tools';
import type { DecoratorFunction } from 'storybook/internal/types';
import { emitTransformCode, useEffect } from 'storybook/preview-api';
import type { XaendarRenderer } from '../types/xaendar-renderer.type';
import { writeStory } from './source.utils';

/**
 * Tells the reference the code of each story: the tag a template writes with its args.
 *
 * @param storyFn - What renders the story.
 * @param context - The story.
 * @returns What it renders.
 */
const writeSource: DecoratorFunction<XaendarRenderer> = (storyFn, context) => {
  const result = storyFn();
  useEffect(() => {
    const { component, unmappedArgs, parameters, originalStoryFn } = context;
    // The code of a story rendering something of its own is the one of its file, which Storybook shows
    if (component && !(originalStoryFn as { userStoryFn?: unknown }).userStoryFn && parameters['docs']?.source?.type !== SourceType.CODE) {
      emitTransformCode(writeStory(component, unmappedArgs), context);
    }
  });
  return result;
};

export const decorators = [writeSource];

/**
 * The reference shows the stories in its page, with their code.
 */
export const parameters = {
  docs: {
    story: { inline: true },
    source: { type: SourceType.DYNAMIC, language: 'html' }
  }
};
