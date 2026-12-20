import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `user-card.xd.component.spec.ts`, the spec `xd generate component` writes, shown by the page
 * tools/testing.
 */
export const GENERATED_SPEC: SourceFile = {
  name: 'user-card.xd.component.spec.ts',
  lang: 'ts',
  code: `// user-card/user-card.xd.component.spec.ts, written by xd g c user-card
import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { UserCardComponent } from './user-card.xd.component';

describe('UserCardComponent', () => {
  afterEach(() => destroyFixtures());

  it('renders its template', () => {
    const fixture = createFixture(UserCardComponent);

    expect(fixture.element).toBeInstanceOf(UserCardComponent);
    expect(fixture.query('p')?.textContent).toContain('user-card works!');
  });
});`
};

/**
 * The snippet `user-card.xd.component.spec.ts` faking the server of an `httpResource` with an interceptor, shown by
 * the page tools/testing.
 */
export const HTTP_FAKE_SPEC: SourceFile = {
  name: 'user-card.xd.component.spec.ts',
  lang: 'ts',
  code: `import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { provideRoot, resetRoot } from '@xaendar/di';
import type { HttpInterceptor } from '@xaendar/http';
import { HttpError, provideHttp, withInterceptors } from '@xaendar/http';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { UserCardComponent } from './user-card.xd.component';

/**
 * Answers the requests in place of the server: no request leaves the spec.
 */
const server = vi.fn<HttpInterceptor>(async request => {
  // The URL is resolved against the address of the document
  const { pathname } = new URL(request.url);
  return pathname === '/api/users/1' ? new Response(JSON.stringify({ id: '1', name: 'Ada' })) : new Response(null, { status: 404 });
});

beforeEach(() => provideRoot([...provideHttp(withInterceptors([server]))]));

afterEach(() => {
  destroyFixtures();
  resetRoot();
  server.mockClear();
});

it('shows the user the server answers', async () => {
  const fixture = createFixture(UserCardComponent, { inputs: { userId: '1' } });

  // Waits for the request, then for what its value renders
  await fixture.whenStable();
  expect(fixture.element.user()?.name).toBe('Ada');
  expect(server).toHaveBeenCalledOnce();
});

it('fails with the status of the response', async () => {
  const fixture = createFixture(UserCardComponent, { inputs: { userId: '2' } });

  await fixture.whenStable();
  expect(fixture.element.user.status()).toBe('error');
  expect(fixture.element.user.error()).toBeInstanceOf(HttpError);
  expect(fixture.element.user.error()).toMatchObject({ status: 404 });
});`
};
