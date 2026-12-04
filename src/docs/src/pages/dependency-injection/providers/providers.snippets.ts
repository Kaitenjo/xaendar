import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `shop-page.xd.component.ts` giving a value and a factory, shown by the "Providers" page.
 */
export const VALUE_OR_FACTORY: SourceFile = {
  name: 'shop-page.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/core/signals';
import { Provide } from '@xaendar/di';
import type { Theme } from './theme';
import { API_URL, THEME } from './tokens';

@Provide([
  // Evaluated once, as the class is declared: every page gives the same string, which never changes
  { token: API_URL, value: '/api/shop' },
  // Called for each page, the first time an element below it injects the theme: each page has its own signal
  { token: THEME, factory: () => signal<Theme>('dark') }
  // { token: THEME, value: signal<Theme>('dark') } would give one signal to every page: switching one would switch all
])
@WebComponent({
  selector: 'ex-shop-page',
  templateUrl: './shop-page.xd.component.html'
})
export class ShopPageComponent extends CustomElement {}`
};

/**
 * The snippet `layout.xd.component.ts` giving one instance under two tokens, shown by the "Providers" page.
 */
export const EXISTING: SourceFile = {
  name: 'layout.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { Provide } from '@xaendar/di';
import { Panels, SidePanels } from './panels';

@Provide([
  SidePanels,
  // The same SidePanels, for the elements asking for any Panels
  { token: Panels, existing: SidePanels }
  // { token: Panels, class: SidePanels } would create a second SidePanels, with a state of its own
])
@WebComponent({
  selector: 'ex-layout',
  templateUrl: './layout.xd.component.html'
})
export class LayoutComponent extends CustomElement {}`
};
