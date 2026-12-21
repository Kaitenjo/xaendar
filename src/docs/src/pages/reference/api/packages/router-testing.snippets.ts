import type { SourceFile } from '../../../../core/sources/source-files.utils';

/**
 * The snippet `users-page.xd.component.spec.ts`, shown by the API reference of router/testing.
 */
export const ROUTED_SPEC: SourceFile = {
  name: 'users-page.xd.component.spec.ts',
  lang: 'ts',
  code: `import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { provideRouter, Router } from '@xaendar/router';
import { installFakeNavigation } from '@xaendar/router/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { routes } from './app.routes';

describe('the routes of the users', () => {
  afterEach(() => {
    disposeProviders(document);
    resetRoot();
  });

  it('shows a user, then another one', async () => {
    using navigation = installFakeNavigation('http://localhost/users/1');
    await provideRoot(provideRouter(routes));
    const router = inject(document, Router);
    expect(router.params()).toEqual({ id: '1' });

    expect(await router.navigate('/users/2')).toBe('done');
    expect(navigation.currentEntry.url).toBe('http://localhost/users/2');
  });

  it('goes back as the button of the browser does', async () => {
    using navigation = installFakeNavigation('http://localhost/users/1');
    await provideRoot(provideRouter(routes));
    const router = inject(document, Router);
    await router.navigate('/users/2');

    await navigation.traverse(0).finished;
    expect(router.path()).toBe('/users/1');
  });
});`
};

/**
 * The snippet `app.routes.spec.ts` checking a table of routes, shown by the API reference of router/testing.
 */
export const CHECKED_ROUTES_SPEC: SourceFile = {
  name: 'app.routes.spec.ts',
  lang: 'ts',
  code: `import { checkRoutes } from '@xaendar/router/testing';
import { expect, it } from 'vitest';
import { routes } from './app.routes';

// { path: 'users/:id' } before { path: 'users/new' }, a route after '**', the same path twice:
// each is a table that works, with a page nobody reaches
it('has no route out of reach', () => {
  expect(checkRoutes(routes).map(problem => problem.message)).toEqual([]);
});`
};

/**
 * The snippet `account.routes.spec.ts` starting the router of a spec, shown by the API reference of router/testing.
 */
export const HARNESS_SPEC: SourceFile = {
  name: 'account.routes.spec.ts',
  lang: 'ts',
  code: `import { withGuards } from '@xaendar/router';
import { startRouter } from '@xaendar/router/testing';
import { expect, it } from 'vitest';
import { routes } from './app.routes';
import { LoginPage } from './login-page.xd.component';
import { Session } from './session.service';

it('sends a visitor to the login, then back to the page asked for', async () => {
  const session = { user: null as string | null };
  // The table as the application starts it, with a double of the service its guards inject
  using app = await startRouter(routes, { url: '/account', features: [withGuards()], providers: [{ token: Session, value: session }] });
  expect(app.router.url()).toBe('/login?from=%2Faccount');
  expect(app.page()).toBeInstanceOf(LoginPage);

  session.user = 'ada';
  expect(await app.navigate('/account')).toBe('done');
  expect(app.page()?.localName).toBe('account-page');

  await app.back();
  expect(app.router.path()).toBe('/login');
});`
};

/**
 * The snippet `signed-in.guard.spec.ts` calling a guard alone, shown by the API reference of router/testing.
 */
export const GUARD_SPEC: SourceFile = {
  name: 'signed-in.guard.spec.ts',
  lang: 'ts',
  code: `import type { GuardContext } from '@xaendar/router';
import { guardContext } from '@xaendar/router/testing';
import { expect, it } from 'vitest';
import { Session } from './session.service';
import { signedIn } from './signed-in.guard';

/**
 * What the guard injects: a session, signed in or not.
 */
const withSession = (user: string | null): GuardContext['inject'] => ((token: unknown) => token === Session ? { user } : undefined) as GuardContext['inject'];

it('lets a signed-in user in', () => {
  expect(signedIn(guardContext({ url: '/account', inject: withSession('ada') }))).toBe(true);
});

it('sends a visitor to the login with the page asked for', () => {
  expect(signedIn(guardContext({ url: '/account?tab=orders', inject: withSession(null) }))).toBe('/login?from=%2Faccount%3Ftab%3Dorders');
});`
};
