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
