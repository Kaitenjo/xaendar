import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `generated-component.ts`, shown by the page tools/cli.
 */
export const GENERATED_COMPONENT: SourceFile = {
  name: 'generated-component.ts',
  lang: 'ts',
  code: `// user-card/user-card.xd.component.ts
import { CustomElement, WebComponent } from '@xaendar/core';

@WebComponent({
  selector: 'user-card',
  styleUrl: './user-card.xd.component.css',
  templateUrl: './user-card.xd.component.html'
})
export class UserCardComponent extends CustomElement {

}

// user-card/user-card.xd.component.html
<p>user-card works!</p>`
};

/**
 * The snippet `generated-route.ts`, shown by the page tools/cli.
 */
export const GENERATED_ROUTE: SourceFile = {
  name: 'generated-route.ts',
  lang: 'ts',
  code: `// src/app.routes.ts, after xd g p user-list --route admin/users
import { defineRoutes } from '@xaendar/router';

export const routes = defineRoutes([
  { path: 'admin/users', load: async () => (await import('./pages/user-list/user-list.xd.component')).UserListComponent },
  { path: '', load: async () => (await import('./pages/home-page/home-page.xd.component')).HomePageComponent }
]);`
};

/**
 * The snippet `generated-guard.ts`, shown by the page tools/cli.
 */
export const GENERATED_GUARD: SourceFile = {
  name: 'generated-guard.ts',
  lang: 'ts',
  code: `// auth.guard.ts
import type { CanActivate } from '@xaendar/router';

export const authGuard: CanActivate = _context => {
  return true;
};

// auth.guard.spec.ts
import { guardContext } from '@xaendar/router/testing';
import { describe, expect, it } from 'vitest';
import { authGuard } from './auth.guard';

describe('authGuard', () => {
  it('lets the navigation go on', () => {
    expect(authGuard(guardContext({ url: '/' }))).toBe(true);
  });
});`
};
