import { createFixture, destroyFixtures, typeText, whenStable } from '@xaendar/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { SanitizedCommentComponent } from './sanitized-comment.xd.component';

/**
 * Mounts the example in the document.
 */
function mount(): SanitizedCommentComponent {
  return createFixture(SanitizedCommentComponent).element;
}

describe('SanitizedCommentComponent', () => {
  afterEach(() => destroyFixtures());

  it('renders the comment without what can run code, and lists what was removed', async () => {
    const element = mount();
    await whenStable();

    const root = element.shadowRoot!;
    const comment = root.querySelector('.comment')!;
    expect(comment.querySelector('b')?.textContent).toBe('release');
    expect(comment.querySelector('a[href="https://example.com"]')).not.toBeNull();
    expect(comment.querySelector('script')).toBeNull();
    expect(comment.querySelector('img')!.hasAttribute('onerror')).toBe(false);
    expect(root.querySelector('.removed')!.textContent!.trim()).toBe('Removed: script, img[onerror], a[href]');
  });

  it('renders again the HTML typed, forgetting what was removed from the previous one', async () => {
    const element = mount();
    await whenStable();
    const textarea = element.shadowRoot!.querySelector('textarea')!;
    typeText(textarea, '<em>fine</em>', { replace: true });
    await whenStable();

    const root = element.shadowRoot!;
    expect(root.querySelector('.comment')!.innerHTML).toBe('<em>fine</em>');
    expect(root.querySelector('.removed')!.textContent).toBe('Nothing removed');
  });
});
