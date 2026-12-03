import { CustomElement, WebComponent } from '@xaendar/core';

/**
 * Two shops on the same page, each with its own cart.
 */
@WebComponent({
  selector: 'ex-shops',
  styleUrl: './shops.css',
  templateUrl: './shops.xd.component.html'
})
export class ShopsComponent extends CustomElement {}
