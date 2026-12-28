import { sanitizeHtml } from '@xaendar/directives';
import { inject, provideRoot } from '@xaendar/di';
import { defineRouterOutlet, provideRouter, Router } from '@xaendar/router';
import { features } from './features';
import { routes } from './app.routes';

await provideRoot(provideRouter(routes, ...features));
await import('./target-root/target-root.xd.component');
defineRouterOutlet();

// What the attacks drive from the page
Object.assign(window, { target: { router: inject(document.body, Router), sanitizeHtml } });
