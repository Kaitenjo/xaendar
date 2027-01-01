import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `watch-cleanup.ts`, shown by the page signals/utilities and the API reference of reactivity.
 */
export const WATCH_CLEANUP: SourceFile = {
  name: 'watch-cleanup.ts',
  lang: 'ts',
  code: `watch([this.latitude, this.longitude], ([latitude, longitude], previous, onCleanup) => {
  const marker = map.addMarker(latitude, longitude);
  // Before the next run, and once the component is destroyed
  onCleanup(() => marker.remove());
}, { owner: this, immediate: true });`
};

/**
 * The snippet `search.ts`, shown by the page signals/utilities and the API reference of reactivity.
 */
export const SEARCH: SourceFile = {
  name: 'search.ts',
  lang: 'ts',
  code: `/**
 * The text of the field.
 */
public readonly text = signal('');
/**
 * The text once the typing stopped.
 */
private readonly _query = debounced(this.text, 300);
/**
 * The results, requested once per pause in the typing, the last ones shown until the next ones arrive.
 */
public readonly results = resource(
  () => this._query() || undefined,
  ({ params, abortSignal }) => search(params, abortSignal),
  { owner: this, keepValue: true }
);`
};

/**
 * The snippet `until.ts`, shown by the page signals/utilities.
 */
export const UNTIL: SourceFile = {
  name: 'until.ts',
  lang: 'ts',
  code: `/**
 * Publishes the article, once the draft being saved is on the server.
 */
public async publish(): Promise<void> {
  await until(() => !this.saving());
  await publishArticle(this.articleId());
}`
};

/**
 * The snippet `signed-in.guard.ts`, shown by the pages signals/utilities and patterns/router and the API reference of reactivity.
 */
export const UNTIL_GUARD: SourceFile = {
  name: 'signed-in.guard.ts',
  lang: 'ts',
  code: `import { readCookie } from '@xaendar/common';
import { resource, until } from '@xaendar/reactivity';
import type { CanActivate } from '@xaendar/router';
import { fetchUser } from './users';

/**
 * Who is signed in, undefined for a guest: loaded once, for the whole application.
 */
export const user = resource(() => 'me', ({ abortSignal }) => fetchUser(abortSignal), { owner: null });

/**
 * Lets in who is signed in: the browser waits for the user, the server reads the request.
 */
export const signedIn: CanActivate = async ({ request, signal }) => {
  const known = request ? readCookie('session', request) : await until(user, { abortSignal: signal });
  return known !== undefined || '/login';
};`
};

/**
 * The snippet `chat.ts`, shown by the page signals/utilities and the API reference of reactivity.
 */
export const RXJS: SourceFile = {
  name: 'chat.ts',
  lang: 'ts',
  code: `import { fromObservable, signal } from '@xaendar/reactivity';
import { interval } from 'rxjs';

const room = signal('general');

// An observable: subscribed while something reads the signal
const seconds = fromObservable(interval(1000), { initial: 0 });

// A function giving one: another room unsubscribes the previous observable
const messages = fromObservable(() => chat.messagesOf(room()), { initial: [] });

// The observables of the browser, where it has them
const clicks = fromObservable(document.body.when('click'));`
};

/**
 * The snippet `to-rxjs.ts`, shown by the page signals/utilities and the API reference of reactivity.
 */
export const TO_RXJS: SourceFile = {
  name: 'to-rxjs.ts',
  lang: 'ts',
  code: `import { watch, type ReadonlySignal } from '@xaendar/reactivity';
import { Observable } from 'rxjs';

/**
 * The other way round: what \`watch\` returns is what unsubscribing calls.
 */
export function toObservable<Value>(source: ReadonlySignal<Value>): Observable<Value> {
  return new Observable(subscriber => watch(source, value => subscriber.next(value), { owner: null, immediate: true }));
}`
};

/**
 * The snippet `prices.ts`, shown by the page signals/utilities and the API reference of reactivity.
 */
export const ITERABLE: SourceFile = {
  name: 'prices.ts',
  lang: 'ts',
  code: `import { fromAsyncIterable } from '@xaendar/reactivity';

/**
 * Reads the prices the server sends, one per line, until the request is aborted.
 */
async function* prices(symbol: string, signal: AbortSignal): AsyncGenerator<number> {
  const response = await fetch(\`/api/prices/\${encodeURIComponent(symbol)}\`, { signal });
  // Not a \`for await\` on the stream, which Safari has from version 27
  const lines = response.body!.pipeThrough(new TextDecoderStream()).pipeThrough(splitLines()).getReader();
  for (let line = await lines.read(); !line.done; line = await lines.read()) {
    yield Number(line.value);
  }
}

// Another symbol aborts the request, and starts another one
const price = fromAsyncIterable(({ abortSignal }) => prices(symbol(), abortSignal));`
};

/**
 * The snippet `external.ts`, shown by the page signals/utilities and the API reference of reactivity.
 */
export const EXTERNAL: SourceFile = {
  name: 'external.ts',
  lang: 'ts',
  code: `import { fromExternal } from '@xaendar/reactivity';

// A store of another library
const cart = fromExternal(changed => store.subscribe(changed), () => store.getState().cart);

// An observer of the browser
const height = fromExternal(changed => {
  const observer = new ResizeObserver(changed);
  observer.observe(panel);
  return () => observer.disconnect();
}, () => panel.offsetHeight);`
};
