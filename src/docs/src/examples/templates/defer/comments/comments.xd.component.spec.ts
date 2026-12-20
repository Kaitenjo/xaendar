import { createFixture, destroyFixtures, getDeferBlocks, installFakeElementInternals, setDeferBlockBehavior, whenStable } from '@xaendar/core/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { CommentsComponent } from './comments.xd.component';

/**
 * Mounts the example in the document.
 */
function mount(): CommentsComponent {
  return createFixture(CommentsComponent).element;
}

/**
 * Reads the comments the list shows.
 */
const commentsOf = (root: ShadowRoot) => Array.from(root.querySelector('ex-comment-list')!.shadowRoot!.querySelectorAll('li'), item => item.textContent);

describe('CommentsComponent', () => {
  // happy-dom has no ElementInternals, which the buttons of the example set their role and state on
  let internals: Disposable;
  beforeAll(() => {
    internals = installFakeElementInternals();
  });

  afterAll(() => internals[Symbol.dispose]());

  afterEach(() => {
    setDeferBlockBehavior('playthrough');
    destroyFixtures();
  });

  it('shows the button of the @placeholder, not the comments', () => {
    const element = mount();
    const root = element.shadowRoot!;

    expect(root.querySelector('ex-button')!.textContent).toBe('Show the comments');
    expect(root.querySelector('ex-comment-list')).toBeNull();
    expect(getDeferBlocks(element).map(({ state }) => state)).toEqual(['placeholder']);
  });

  it('shows the comments in place of the button once it is clicked and their module is loaded', async () => {
    const root = mount().shadowRoot!;
    // The triggers of the @defer are armed once the template holding it is rendered
    await whenStable();

    root.querySelector<HTMLElement>('ex-button')!.dispatchEvent(new Event('mouseover', { bubbles: true }));
    root.querySelector<HTMLElement>('ex-button')!.click();
    // The first import of the module goes through the transform of the test runner
    await vi.waitFor(() => expect(root.querySelector('ex-comment-list')).not.toBeNull(), { timeout: 15000 });

    expect(root.querySelector('ex-button')).toBeNull();
    expect(commentsOf(root)).toEqual(['Clear and short.', 'The counter example helped.', 'More on effects, please.']);
  }, 20000);

  it('shows each part of the @defer driven by hand', async () => {
    setDeferBlockBehavior('manual');
    const element = mount();
    const root = element.shadowRoot!;
    const [comments] = getDeferBlocks(element);

    await comments.render('loading');
    expect(root.querySelector('.note')!.textContent).toBe('Loading the comments…');
    await comments.render('complete');

    expect(comments.state).toBe('complete');
    expect(root.querySelector('.note')).toBeNull();
    expect(commentsOf(root)).toHaveLength(3);
  }, 20000);
});
