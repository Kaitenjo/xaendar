import type { _Context } from '../../types/context.type';
import type { DeferBlockBehavior } from '../../types/defer-testing/defer-block-behavior.type';
import type { DeferBlockFixture } from '../../types/defer-testing/defer-block-fixture.type';
import { COMPONENT } from '../../costants';
import { addCleanup } from '../context/context.util';

/**
 * How the `@defer` blocks behave in the tests, `undefined` outside of them: `@xaendar/core/testing` sets it once
 * imported, so that a page registers none of its blocks.
 */
let behavior: DeferBlockBehavior | undefined;

/**
 * The `@defer` blocks the tests can drive, in the order they are rendered, by the shadow root of the component whose
 * template declares them, or by the root node they are rendered in outside of any component.
 */
const blocks = new WeakMap<Node, DeferBlockFixture[]>();

/**
 * Sets how the `@defer` blocks rendered from now on behave in the tests: `playthrough`, the default once
 * `@xaendar/core/testing` is imported, as in the browser, or `manual`, their triggers never armed, each part shown by
 * the `render` of the blocks {@link getDeferBlocks} finds. Call it before rendering the components to test.
 *
 * @example
 * setDeferBlockBehavior('manual');
 * const element = document.body.appendChild(document.createElement('blog-post'));
 * const [comments] = getDeferBlocks(element);
 * await comments.render('complete');
 *
 * @param value - The behavior.
 */
export function setDeferBlockBehavior(value: DeferBlockBehavior): void {
  behavior = value;
}

/**
 * Tells whether the tests drive the `@defer` blocks: only then a block creates the object driving it, and stays held by
 * its context once its content is shown.
 *
 * @returns `true` once `@xaendar/core/testing` is imported.
 */
export function testsDeferBlocks(): boolean {
  return behavior !== undefined;
}

/**
 * Tells whether the tests render the `@defer` blocks by hand, so that a block never arms its triggers, not even when the
 * component holding it resumes.
 *
 * @returns `true` while the behavior is `manual`.
 */
export function rendersDeferBlocksByHand(): boolean {
  return behavior === 'manual';
}

/**
 * Registers a `@defer` block in the tests, which find it by the component whose template declares it, until its context
 * is destroyed: wherever it renders, in the shadow root of the component, in an element `@@portal` moved into another
 * root, or in another component rendering a template of the first one. Called only in the tests (see
 * {@link testsDeferBlocks}): outside of them a block creates nothing to register.
 *
 * @param parentNode - The node the block is rendered into.
 * @param parentContext - The context owning the block.
 * @param fixture - Drives the block.
 * @returns `true` when the tests drive the blocks by hand, so that the triggers of the block are never armed.
 */
export function registerDeferBlock(parentNode: Node, parentContext: _Context, fixture: DeferBlockFixture): boolean {
  // N.B. The root node of the parent node is the one of the element @@portal moved, already moved when the block renders
  const root = (parentContext[COMPONENT] as Partial<Element> | undefined)?.shadowRoot ?? parentNode.getRootNode();
  const registered = blocks.get(root);
  registered ? registered.push(fixture) : blocks.set(root, [fixture]);
  addCleanup(parentContext, () => {
    const list = blocks.get(root)!;
    list.splice(list.indexOf(fixture), 1);
  });

  return behavior === 'manual';
}

/**
 * Finds the `@defer` blocks of the template of a component, in the order they are rendered, wherever they render (an
 * element `@@portal` moved, another component rendering one of its templates), the ones rendered by the content of other
 * blocks included once rendered, and the ones destroyed left out. Only the blocks rendered once `@xaendar/core/testing`
 * is imported are found.
 *
 * @param host - The element of the component.
 * @returns The blocks, each one with the part it shows and the function showing another one.
 */
export function getDeferBlocks(host: Element): DeferBlockFixture[] {
  const registered = host.shadowRoot && blocks.get(host.shadowRoot);
  return registered ? Array.from(registered) : [];
}