import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `post.xd.component.spec.ts`, shown by the API reference of core-testing and the pages templates/defer and
 * tools/testing.
 */
export const DEFER_TESTING: SourceFile = {
  name: 'post.xd.component.spec.ts',
  lang: 'ts',
  code: `import { createFixture, destroyFixtures, getDeferBlocks, setDeferBlockBehavior } from '@xaendar/core/testing';
import { afterEach, expect, it } from 'vitest';
import { PostComponent } from './post.xd.component';

afterEach(() => {
  destroyFixtures();
  setDeferBlockBehavior('playthrough');
});

it('shows the comments once loaded', async () => {
  // Before mounting: the triggers of the blocks never fire
  setDeferBlockBehavior('manual');
  const fixture = createFixture(PostComponent);
  const [comments] = getDeferBlocks(fixture.element);
  expect(comments.state).toBe('placeholder');

  await comments.render('loading');
  // Waits for the modules of the content
  await comments.render('complete');
  expect(fixture.query('app-comments')).not.toBeNull();
});`
};
