import { createFixture, destroyFixtures, installFakeElementInternals, whenStable } from '@xaendar/core/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { NotificationComponent } from './notification.xd.component';
import { NotificationsComponent } from './notifications.xd.component';

/**
 * Mounts the example in the document.
 */
function mount(): NotificationsComponent {
  return createFixture(NotificationsComponent).element;
}

/**
 * The notifications in the stack of the example.
 */
function notificationsOf(element: NotificationsComponent): NotificationComponent[] {
  return Array.from(element.shadowRoot!.querySelector('.stack')!.children).filter(child => child instanceof NotificationComponent);
}

describe('NotificationsComponent', () => {
  // happy-dom has no ElementInternals, which the buttons of the example set their role and state on
  let internals: Disposable;
  beforeAll(() => {
    internals = installFakeElementInternals();
  });

  afterAll(() => internals[Symbol.dispose]());

  afterEach(() => destroyFixtures());

  it('creates the notifications in the stack, marking only the newest one', async () => {
    const element = mount();
    await whenStable();

    element.add();
    element.add();
    await whenStable();
    const notifications = notificationsOf(element);

    expect(notifications.map(notification => notification.textContent)).toEqual(['Notification #1', 'Notification #2']);
    expect(notifications.map(notification => notification.classList.contains('newest'))).toEqual([false, true]);
    expect(element.open()).toBe(2);
  });

  it('makes the notifications urgent only while urgent holds', async () => {
    const element = mount();
    await whenStable();
    element.add();

    element.toggleUrgent();
    await whenStable();
    expect(notificationsOf(element)[0].level()).toBe('urgent');

    element.toggleUrgent();
    await whenStable();
    expect(notificationsOf(element)[0].level()).toBe('info');
  });

  it('destroys a notification when it is dismissed', async () => {
    const element = mount();
    await whenStable();
    element.add();
    element.add();
    await whenStable();

    notificationsOf(element)[1].dismiss();
    await whenStable();

    expect(notificationsOf(element).map(notification => notification.textContent)).toEqual(['Notification #1']);
    expect(element.open()).toBe(1);
  });

  it('destroys the notifications still open along with it', async () => {
    const fixture = createFixture(NotificationsComponent);
    const element = fixture.element;
    await whenStable();
    element.add();
    const stack = element.shadowRoot!.querySelector('.stack')!;

    fixture.destroy();

    expect(stack.children).toHaveLength(0);
    expect(element.open()).toBe(0);
  });

  it('keeps the notifications still open while code moves it with the DOM APIs, suspended then resumed', async () => {
    const element = mount();
    await whenStable();
    element.add();
    const stack = element.shadowRoot!.querySelector('.stack')!;
    const parent = element.parentNode!;

    element.remove();
    parent.append(element);

    expect(stack.children).toHaveLength(1);
    expect(element.open()).toBe(1);
  });
});
