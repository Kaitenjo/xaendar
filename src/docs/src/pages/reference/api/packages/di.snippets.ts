import type { SourceFile } from '../../../../core/sources/source-files.utils';

/**
 * The snippet `tokens.ts`, shown by the API reference of di.
 */
export const TOKENS: SourceFile = {
  name: 'tokens.ts',
  lang: 'ts',
  code: `import { DIToken } from '@xaendar/di';
import { signal, type Signal } from '@xaendar/reactivity';
import type { Theme } from './theme';

/**
 * Given by an element or by the root: injected where nobody gives it, it throws.
 */
export const API_URL = new DIToken<string>('API_URL');
/**
 * Created by the root, once per document, where nobody gives it: a signal, since the theme changes.
 */
export const THEME = new DIToken<Signal<Theme>>('THEME', { factory: () => signal<Theme>('light') });`
};

/**
 * The snippet `cart.service.ts`, shown by the API reference of di.
 */
export const CART_SERVICE: SourceFile = {
  name: 'cart.service.ts',
  lang: 'ts',
  code: `import { inject, ProvideIn } from '@xaendar/di';
import { computed, signal } from '@xaendar/reactivity';
import type { Item } from './item';
import { API_URL } from './tokens';

/**
 * Created by the root of the document the first time it is injected, unless an element above gives one.
 */
@ProvideIn('root')
export class CartService {
  /**
   * The items: what changes is a signal, the service stays the same instance.
   */
  public readonly items = signal<Item[]>([]);
  /**
   * How many items the cart holds.
   */
  public readonly count = computed(() => this.items().length);
  /**
   * Looked up from the node giving the service: an element above, or the root.
   */
  private readonly _url = inject(API_URL);

  public async add(item: Item): Promise<void> {
    await fetch(\`\${this._url}/cart\`, { method: 'POST', body: JSON.stringify(item) });
    this.items.update(items => [...items, item]);
  }
}`
};

/**
 * The snippet `shop-page.xd.component.ts`, shown by the API reference of di.
 */
export const SHOP_PAGE: SourceFile = {
  name: 'shop-page.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { Provide } from '@xaendar/di';
import { signal } from '@xaendar/reactivity';
import { CartService } from './cart.service';
import { ConsoleLogger, Logger } from './logger';
import { Store } from './store';
import type { Theme } from './theme';
import { API_URL, THEME } from './tokens';

@Provide([
  CartService,                                        // a cart per page, instead of the one of the root
  { token: API_URL, value: '/api/shop' },
  { token: Logger, class: ConsoleLogger },
  { token: THEME, factory: () => signal<Theme>('dark') },  // a signal per page: a value would be one signal for every page
  { token: Store, existing: CartService }             // the cart, under the token of the interface it implements
])
@WebComponent({
  selector: 'ex-shop-page',
  templateUrl: './shop-page.xd.component.html'
})
export class ShopPageComponent extends CustomElement {}`
};

/**
 * The snippet `shop-page.xd.component.html`, shown by the API reference of di.
 */
export const SHOP_PAGE_TEMPLATE: SourceFile = {
  name: 'shop-page.xd.component.html',
  lang: 'html',
  code: `<!-- Both find the providers of ex-shop-page: in its shadow root, and in its light DOM -->
<header><ex-cart-badge></ex-cart-badge></header>
<slot></slot>`
};

/**
 * The snippet `product-id.token.ts`, shown by the API reference of di: a module of its own, since the component imports
 * the children of its template, which import the token.
 */
export const PRODUCT_ID: SourceFile = {
  name: 'product-id.token.ts',
  lang: 'ts',
  code: `import type { InputSignal } from '@xaendar/core';
import { DIToken } from '@xaendar/di';

/**
 * In a file of its own: the card imports the components of its template, which import the token.
 */
export const PRODUCT_ID = new DIToken<InputSignal<string>>('PRODUCT_ID');`
};

/**
 * The snippet `product-card.xd.component.ts`, shown by the API reference of di.
 */
export const PRODUCT_CARD: SourceFile = {
  name: 'product-card.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, Property, WebComponent, type InputSignal } from '@xaendar/core';
import { Provide } from '@xaendar/di';
import { PRODUCT_ID } from './product-id.token';

@Provide([
  // Declared once for the class: the factory receives the element giving the value
  { token: PRODUCT_ID, factory: owner => (owner as ProductCardComponent).productId }
])
@WebComponent({
  selector: 'ex-product-card',
  templateUrl: './product-card.xd.component.html'
})
export class ProductCardComponent extends CustomElement {
  @Property('')
  public accessor productId!: InputSignal<string>;
}`
};

/**
 * The snippet `cart-badge.xd.component.ts`, shown by the API reference of di.
 */
export const CART_BADGE: SourceFile = {
  name: 'cart-badge.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import type { Signal } from '@xaendar/reactivity';
import { CartService } from './cart.service';
import type { Theme } from './theme';
import { THEME } from './tokens';

@WebComponent({
  selector: 'ex-cart-badge',
  templateUrl: './cart-badge.xd.component.html'
})
export class CartBadgeComponent extends CustomElement {
  /**
   * The cart of the closest element giving one, else the one of the root: looked up at the first read.
   */
  @Inject(CartService)
  public accessor cart!: CartService;
  /**
   * The theme, when an element above or the root gives one.
   */
  @Inject(THEME, { optional: true })
  public accessor theme!: Signal<Theme> | undefined;
}`
};

/**
 * The snippet `cart-badge.xd.component.html`, shown by the API reference of di.
 */
export const CART_BADGE_TEMPLATE: SourceFile = {
  name: 'cart-badge.xd.component.html',
  lang: 'html',
  code: `<!-- The template reads the accessor once the element is connected: the binding follows the signal count -->
<span class="badge">{ cart.count() }</span>`
};

/**
 * The snippet `inject-options.ts`, shown by the API reference of di.
 */
export const INJECT_OPTIONS: SourceFile = {
  name: 'inject-options.ts',
  lang: 'ts',
  code: `@Provide([TreeLevel])
@WebComponent({
  selector: 'ex-tree-node',
  templateUrl: './tree-node.xd.component.html'
})
export class TreeNodeComponent extends CustomElement {
  /**
   * The level this node gives to the nodes below it.
   */
  @Inject(TreeLevel, { self: true })
  public accessor level!: TreeLevel;
  /**
   * The level of the node around this one, passing over its own: undefined for a root node.
   */
  @Inject(TreeLevel, { skipSelf: true, optional: true })
  public accessor parentLevel!: TreeLevel | undefined;
}`
};

/**
 * The snippet `cart-counter.ts`, shown by the API reference of di.
 */
export const PLAIN_ELEMENT: SourceFile = {
  name: 'cart-counter.ts',
  lang: 'ts',
  code: `import { inject, Provide } from '@xaendar/di';
import { CartService } from './cart.service';

/**
 * A custom element written without Xaendar and without decorators: it injects once connected.
 */
class CartCounter extends HTMLElement {
  private _cart: CartService | undefined;

  public connectedCallback(): void {
    this._cart ??= inject(this, CartService);
    this.textContent = String(this._cart.count());
  }
}
customElements.define('ex-cart-counter', CartCounter);

/**
 * A plain element giving a cart to the elements below it: the decorator called on the class.
 */
class CartScope extends HTMLElement {}
Provide([CartService])(CartScope);
customElements.define('ex-cart-scope', CartScope);`
};

/**
 * The snippet `late-ancestor.ts`, shown by the API reference of di.
 */
export const LATE_ANCESTOR: SourceFile = {
  name: 'late-ancestor.ts',
  lang: 'ts',
  code: `export class CartCounter extends HTMLElement {
  private _cart: CartService | undefined;

  public connectedCallback(): void {
    /*
      <ex-shop-page>, which gives the cart, is in the page but its module loads later:
      the value is injected once its class is defined
    */
    customElements.whenDefined('ex-shop-page').then(() => {
      this._cart = inject(this, CartService);
    });
  }
}`
};

/**
 * The snippet `main.ts`, shown by the API reference of di.
 */
export const MAIN: SourceFile = {
  name: 'main.ts',
  lang: 'ts',
  code: `import { provideRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { ConsoleLogger, Logger } from './app/logger';
import { API_URL } from './app/tokens';

loadSignals();
// Once, before the components are defined
provideRoot([
  { token: API_URL, value: 'https://api.example.com' },
  { token: Logger, class: ConsoleLogger }
]);

await import('./app/app.xd.component');`
};

/**
 * The snippet `main.ts` with the initializers of the root, shown by the API reference of di.
 */
export const ROOT_INITIALIZERS: SourceFile = {
  name: 'main.ts',
  lang: 'ts',
  code: `import { inject, provideRoot, provideRootInitializer } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { I18nService } from './app/i18n.service';
import { RouterService } from './app/router.service';

loadSignals();
// The root starts at once: its initializers are called in this order, the asynchronous one awaited
await provideRoot([
  I18nService,
  RouterService,
  provideRootInitializer(async () => {
    // inject() works before the first await
    const i18n = inject(I18nService);
    await i18n.load(navigator.language);
  }),
  provideRootInitializer(() => inject(RouterService).listen())
]);

// The texts are loaded: the components can read them from their first render
await import('./app/app.xd.component');`
};

/**
 * The snippet `shop-page.xd.component.ts` with an initializer, shown by the API reference of di.
 */
export const ELEMENT_INITIALIZER: SourceFile = {
  name: 'shop-page.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { inject, Provide, provideInitializer } from '@xaendar/di';
import { CartService } from './cart.service';

@Provide([
  CartService,
  // As each page is connected, before its own code runs: the cart is restored before anyone below reads it
  provideInitializer(() => inject(CartService).restore())
])
@WebComponent({
  selector: 'ex-shop-page',
  templateUrl: './shop-page.xd.component.html'
})
export class ShopPageComponent extends CustomElement {}`
};

/**
 * The snippet `settings-page.xd.component.ts` connecting once its initializers are over, shown by the API reference of
 * di.
 */
export const WAIT_FOR_INITIALIZERS: SourceFile = {
  name: 'settings-page.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { inject, Provide, provideInitializer, waitForInitializers } from '@xaendar/di';
import { SettingsService } from './settings.service';

@Provide([
  SettingsService,
  provideInitializer(() => inject(SettingsService).load()),
  waitForInitializers()
])
@WebComponent({
  selector: 'ex-settings-page',
  templateUrl: './settings-page.xd.component.html'
})
// onInit and the template run once the settings are loaded: they read them without waiting
export class SettingsPageComponent extends CustomElement {}`
};

/**
 * The snippet `cart-badge.xd.component.spec.ts`, shown by the API reference of di.
 */
export const TEST_ROOT: SourceFile = {
  name: 'cart-badge.xd.component.spec.ts',
  lang: 'ts',
  code: `import { provideRoot, resetRoot } from '@xaendar/di';
import { signal } from '@xaendar/reactivity';
import { afterEach, expect, it } from 'vitest';
import { CartService } from './cart.service';
import './cart-badge.xd.component';

afterEach(() => {
  resetRoot();
  document.body.replaceChildren();
});

it('shows how many items the cart holds', async () => {
  const items = signal([{ id: 1 }, { id: 2 }]);
  provideRoot([{ token: CartService, value: { items, count: () => items().length } as unknown as CartService }]);
  const badge = document.createElement('ex-cart-badge');
  document.body.append(badge);

  expect(badge.shadowRoot!.textContent).toContain('2');
});`
};

/**
 * The snippet `trading-desk.xd.component.ts`, shown by the API reference of di.
 */
export const DISPOSE: SourceFile = {
  name: 'trading-desk.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { disposeProviders, inject, Provide } from '@xaendar/di';
import { PRICES_URL } from './tokens';

/**
 * Created for each desk: it closes its socket once disposed of.
 */
export class LivePrices {
  private readonly _socket = new WebSocket(inject(PRICES_URL));

  public [Symbol.dispose](): void {
    this._socket.close();
  }
}

@Provide([LivePrices])
@WebComponent({
  selector: 'ex-trading-desk',
  templateUrl: './trading-desk.xd.component.html'
})
export class TradingDeskComponent extends CustomElement {
  /**
   * A component removed is destroyed: the values its providers created are disposed of.
   */
  public onDestroy(): void {
    disposeProviders(this);
  }
}`
};

/**
 * The snippet `signup-form.xd.component.ts`, shown by the API reference of di.
 */
export const MULTIPLE: SourceFile = {
  name: 'signup-form.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { DIToken, Inject, Provide } from '@xaendar/di';
import { EmailValidator, required, type Validator } from './validators';

/**
 * Multiple: each provider gives one Validator, the injection gives the array.
 */
export const VALIDATORS = new DIToken<readonly Validator[], true>('VALIDATORS', { multi: true });
/**
 * Not multiple: a provider gives the whole array, or one element with multi: true.
 */
export const HINTS = new DIToken<readonly string[]>('HINTS');

@Provide([
  { token: VALIDATORS, value: required },
  { token: VALIDATORS, class: EmailValidator },
  { token: HINTS, value: 'Use your work email', multi: true }
])
@WebComponent({
  selector: 'ex-signup-form',
  templateUrl: './signup-form.xd.component.html'
})
export class SignupFormComponent extends CustomElement {
  /**
   * [required, an EmailValidator]: the elements the closest element giving the token gives.
   */
  @Inject(VALIDATORS)
  public accessor validators!: readonly Validator[];
}`
};

/**
 * The snippet `toolbar.xd.component.ts`, shown by the API reference of di.
 */
export const MERGE_ACTIONS: SourceFile = {
  name: 'toolbar.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { type Action, ACTIONS } from './actions';

@WebComponent({
  selector: 'ex-toolbar',
  templateUrl: './toolbar.xd.component.html'
})
export class ToolbarComponent extends CustomElement {
  /**
   * The actions of the root, then of the application shell, then of the page around the toolbar: an empty array
   * when nobody gives any.
   */
  @Inject(ACTIONS, { merge: true })
  public accessor actions!: readonly Action[];
}`
};

/**
 * The snippet `open-dialog.ts`, shown by the API reference of di and the Providers page.
 */
export const OPEN_DIALOG: SourceFile = {
  name: 'open-dialog.ts',
  lang: 'ts',
  code: `import { createInjector, inject, provideOn } from '@xaendar/di';
import { DialogStore } from './dialog.store';

/**
 * The providers of every dialog: one list, so one class shared by their injectors.
 */
const DIALOG_PROVIDERS = [DialogStore] as const;

/**
 * Opens a dialog whose content injects a store of its own, as if a component around it gave it.
 *
 * @returns Closes the dialog.
 */
export function openDialog(title: string, content: HTMLElement): () => void {
  const injector = createInjector(DIALOG_PROVIDERS, document);
  // What changes at each call goes into a value of the injector, not into its providers
  inject(injector, DialogStore).title.set(title);
  const dialog = document.createElement('dialog');
  // Before the dialog is connected: its content looks its values up once connected
  provideOn(dialog, injector);
  dialog.append(content);
  document.body.append(dialog);
  dialog.showModal();
  return () => {
    dialog.remove();
    // Disposes of the store, and unlinks the dialog
    injector[Symbol.dispose]();
  };
}`
};

/**
 * The snippet `cart.service.spec.ts`, shown by the API reference of di.
 */
export const INJECTOR_TEST: SourceFile = {
  name: 'cart.service.spec.ts',
  lang: 'ts',
  code: `import { createInjector, inject } from '@xaendar/di';
import { expect, it, vi } from 'vitest';
import { CartService } from './cart.service';
import { API_URL } from './tokens';

it('adds an item to the cart', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response()));
  // Disposed of at the end of the block: no root to reset
  using injector = createInjector([{ token: API_URL, value: 'https://api.test' }, CartService], document);
  const cart = inject(injector, CartService);
  await cart.add({ id: 1 });

  expect(cart.count()).toBe(1);
});`
};
