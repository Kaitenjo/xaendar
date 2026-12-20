/**
 * A difference between the HTML the server rendered and the DOM the browser rendered from it, found by
 * `observeHydration` of `@xaendar/ssr/testing`:
 *
 * - `warning`: a warning of the hydration (`Xaendar: the server rendered …`), written when the browser renders other
 *   nodes than the server, which it creates or removes;
 * - `text`: a text the browser wrote again, since its value differs, without any warning;
 * - `attribute`: an attribute the browser wrote, added or removed, without any warning;
 * - `created`: a node the browser created, where the server rendered none;
 * - `removed`: a node of the server the browser removed.
 *
 * The comments marking the dynamic parts, the `<style>` of the server and its attributes `data-xd-*`, which the browser
 * removes, and the empty texts it creates, are not differences, nor the `@placeholder` of a `@client`, or of a `@defer`
 * whose trigger fires, replaced by the nodes of the block: a text or an attribute written in an adopted `@placeholder`
 * before it goes still is. The inline style the server moved into a rule of its
 * `<style data-xd-style>` is an attribute as any other, its value on the server being the declarations of the rule:
 * the browser writing them back in the element is no difference.
 */
export type HydrationMismatch =
  | {
    /**
     * A warning of the hydration.
     */
    readonly kind: 'warning';
    /**
     * The text of the warning.
     */
    readonly message: string;
  }
  | {
    /**
     * A text written again.
     */
    readonly kind: 'text';
    /**
     * The node of the text, a comment included.
     */
    readonly node: CharacterData;
    /**
     * The text of the server.
     */
    readonly server: string;
    /**
     * The text of the browser.
     */
    readonly browser: string;
  }
  | {
    /**
     * An attribute written, added or removed.
     */
    readonly kind: 'attribute';
    /**
     * The element.
     */
    readonly element: Element;
    /**
     * The name of the attribute.
     */
    readonly name: string;
    /**
     * The value of the server, `null` when the server wrote no attribute; for `style`, the declarations of the rule the
     * server moved it into, `null` when the rule holds none.
     */
    readonly server: string | null;
    /**
     * The value of the browser, `null` when the browser removed it.
     */
    readonly browser: string | null;
  }
  | {
    /**
     * A node created by the browser, or one of the server it removed.
     */
    readonly kind: 'created' | 'removed';
    /**
     * The node.
     */
    readonly node: Node;
    /**
     * The node it was inserted into, or removed from: an element, or a shadow root.
     */
    readonly parent: Node;
  };
