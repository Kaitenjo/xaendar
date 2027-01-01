import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `load-on-input.ts`, shown by the page patterns/async-data.
 */
export const LOAD_ON_INPUT: SourceFile = {
  name: 'load-on-input.ts',
  lang: 'ts',
  code: `/**
 * A card loading its user whenever the id changes.
 */
@WebComponent({ selector: 'ex-user-card', templateUrl: './user-card.xd.component.html' })
export class UserCardComponent extends CustomElement {
  /**
   * The id of the user to show.
   */
  @Property(0)
  public accessor userId!: InputSignal<number>;
  /**
   * The user, loaded again whenever userId changes: the resource starts once the card is connected, its input set,
   * and aborts the request in progress when the card is destroyed.
   */
  public readonly user = resource(
    () => this.userId(),
    ({ params, abortSignal }) => fetchUser(params, abortSignal),
    { owner: this }
  );
}`
};

/**
 * The snippet `reload-and-set.ts`, shown by the page patterns/async-data.
 */
export const RELOAD_AND_SET: SourceFile = {
  name: 'reload-and-set.ts',
  lang: 'ts',
  code: `/**
 * The tasks of the list, an empty list while they load.
 */
public readonly tasks = resource(
  () => this.listId(),
  ({ params, abortSignal }) => fetchTasks(params, abortSignal),
  { owner: this, defaultValue: [] }
);

/**
 * Adds a task at once, then saves it: the list shown is the local one until the server answers, then the one it sends.
 *
 * @param title - The title of the task.
 */
public async add(title: string): Promise<void> {
  this.tasks.update(tasks => [...tasks, { title, done: false }]);
  try {
    await saveTask(this.listId(), title);
  } finally {
    this.tasks.reload();
  }
}`
};

/**
 * The snippet `orders.ts`, shown by the page patterns/async-data.
 */
export const KEEP_VALUE: SourceFile = {
  name: 'orders.ts',
  lang: 'ts',
  code: `/**
 * The page shown.
 */
public readonly page = signal(1);
/**
 * The orders of the page, the ones of the page before shown while they load.
 */
public readonly orders = resource(
  () => this.page(),
  ({ params, abortSignal }) => fetchOrders(params, abortSignal),
  { owner: this, keepValue: true }
);`
};

/**
 * The snippet `orders.html`, shown by the page patterns/async-data.
 */
export const KEEP_VALUE_TEMPLATE: SourceFile = {
  name: 'orders.html',
  lang: 'html',
  code: `@await (orders) {
  <ul class.stale="{orders.isLoading()}">
    @for (order of orders(); track order.id) {
      <li>{ order.title }</li>
    }
  </ul>
} @loading {
  <p>Loading…</p>
} @error {
  <p>This page is not available.</p>
}
<button (click)="page.set(page() + 1)">Next</button>`
};

/**
 * The snippet `server-resource.ts`, shown by the page patterns/async-data.
 */
export const SERVER_RESOURCE: SourceFile = {
  name: 'server-resource.ts',
  lang: 'ts',
  code: `/**
 * The page of a product, rendered on the server with its data.
 */
@WebComponent({ selector: 'product-page', templateUrl: './product-page.xd.component.html' })
export class ProductPageComponent extends CustomElement {
  /**
   * The id of the product to show.
   */
  @Property('')
  public accessor productId!: InputSignal<string>;
  /**
   * The product: the server waits for it before writing the page, and transfers it under its key, so the browser
   * starts from it without calling the loader again.
   */
  public readonly product = resource(
    () => this.productId(),
    ({ params, abortSignal }) => fetchProduct(params, abortSignal),
    { owner: this, key: id => \`product:\${id}\` }
  );
}`
};

/**
 * The snippet `user-card.xd.component.spec.ts`, shown by the page patterns/async-data.
 */
export const RESOURCE_SPEC: SourceFile = {
  name: 'user-card.xd.component.spec.ts',
  lang: 'ts',
  code: `import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { UserCardComponent } from './user-card.xd.component';
import { fetchUser } from './users';

vi.mock('./users', () => ({ fetchUser: vi.fn() }));

afterEach(() => destroyFixtures());

it('shows the user once loaded', async () => {
  vi.mocked(fetchUser).mockResolvedValue({ id: 1, name: 'Ada' });
  const fixture = createFixture(UserCardComponent, { inputs: { userId: 1 } });

  // Waits for the request, then for what its value renders
  await fixture.whenStable();
  expect(fixture.element.user()?.name).toBe('Ada');
});

it('shows the loading state while the request runs', async () => {
  const pending = Promise.withResolvers<{ id: number, name: string }>();
  vi.mocked(fetchUser).mockReturnValue(pending.promise);
  const fixture = createFixture(UserCardComponent, { inputs: { userId: 1 } });

  // The effects only: the request is still running
  await fixture.whenStable({ resources: false });
  expect(fixture.element.user.status()).toBe('loading');
  pending.resolve({ id: 1, name: 'Ada' });
  await fixture.whenStable();
  expect(fixture.element.user.status()).toBe('resolved');
});`
};

/**
 * The snippet `bootstrap.ts`, shown by the page patterns/async-data: the interceptors of the HttpClient.
 */
export const HTTP_INTERCEPTORS: SourceFile = {
  name: 'bootstrap.ts',
  lang: 'ts',
  code: `import { provideRoot } from '@xaendar/di';
import { provideHttp, withInterceptors, type HttpInterceptor } from '@xaendar/http';
import { Session } from './app/session.service';

/**
 * Adds the token of the session to the requests of the API, never to another origin. A token the server does not
 * have (kept in the storage of the browser) leaves its requests without it there: give the resources it authenticates
 * \`transfer: false\`, or the browser adopts the value the server loaded as a guest.
 */
const auth: HttpInterceptor = (request, next, { inject }) => {
  const token = inject(Session).token();
  if (!token || !request.url.startsWith('https://api.example.com/')) {
    return next(request);
  }

  const headers = new Headers(request.headers);
  headers.set('Authorization', \`Bearer \${token}\`);
  return next(new Request(request, { headers }));
};

await provideRoot([...provideHttp(withInterceptors([auth]))]);
await import('./app/app.component');`
};

/**
 * The snippet `order.xd.component.ts`, shown by the page patterns/async-data.
 */
export const API_MESSAGE: SourceFile = {
  name: 'order.xd.component.ts',
  lang: 'ts',
  code: `/**
 * The order shown.
 */
public readonly order = httpRequest<Order>(() => \`/api/orders/\${pathSegment(this.orderId())}\`, { owner: this });

/**
 * Says why the order is not there, as the API says it: { "title": "This order was cancelled" }.
 *
 * @param error - The error of the request.
 * @returns The message of the API, else one for the reader.
 */
public messageOf(error: unknown): string {
  const problem = error instanceof HttpError ? error.body as { readonly title?: string } | undefined : undefined;
  return problem?.title ?? 'The order could not be loaded';
}`
};

/**
 * The snippet `order.xd.component.html`, shown by the page patterns/async-data.
 */
export const API_MESSAGE_TEMPLATE: SourceFile = {
  name: 'order.xd.component.html',
  lang: 'html',
  code: `@await (order) {
  <h2>{ order().name }</h2>
} @loading {
  <p>Loading…</p>
} @error (error) {
  <p role="alert">{ messageOf(error) }</p>
}`
};

/**
 * The snippet `time-limit.interceptor.ts`, shown by the page patterns/async-data.
 */
export const TIME_LIMIT: SourceFile = {
  name: 'time-limit.interceptor.ts',
  lang: 'ts',
  code: `/**
 * Gives up, after ten seconds, a request nothing answers: the signal of the caller still aborts it.
 */
export const timeLimit: HttpInterceptor = (request, next) => next(new Request(request, { signal: AbortSignal.timeout(10_000) }));`
};
