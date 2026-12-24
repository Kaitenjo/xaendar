import type { JSX } from '@solidjs/web';
import { createSignal } from 'solid-js';

declare module '@solidjs/web/jsx-runtime' {
  namespace JSX {
    interface IntrinsicElements {
      /**
       * The Xaendar element, declared so TSX accepts its tag, its input and its event.
       */
      'ex-qty-picker': HTMLAttributes<HTMLElement> & { 'prop:value'?: number, onChanged?: EventHandler<HTMLElement, CustomEvent<number>> };
    }
  }
}

/**
 * Drives the Xaendar element from Solid: `prop:value` assigns the quantity to its input, and `onChanged` reads the
 * quantity it proposes back: Solid adds the listener on the element itself, for the name of the event in lower case.
 *
 * @returns The panel to render.
 */
export function App(): JSX.Element {
  const [quantity, setQuantity] = createSignal(0);

  return (
    <div class="panel">
      <ex-qty-picker prop:value={quantity()} onChanged={event => setQuantity(event.detail)} />
      <p>
        Solid state: <strong>{quantity()}</strong>
      </p>
      <button type="button" onClick={() => setQuantity(value => value + 5)}>
        +5 from Solid
      </button>
    </div>
  );
}
