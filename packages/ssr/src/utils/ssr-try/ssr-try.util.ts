import { _COMPONENT, _getComponentRuntime, _SSR_MARKERS, type _Context } from '@xaendar/core';
import type { ServerParentNode } from '../../dom/types/server-parent-node.type';
import type { ServerOutput } from '../../types/server-output.type';
import type { ServerRuntime, ServerTryBlock } from '../../types/server-runtime.type';
import { abandonOutput, renderLater } from '../abandon-output/abandon-output.util';
import { _addTransferable, _renderInTree, _runOnServer } from '../server-runtime/server-runtime.util';
import { settle } from '../server-styles/server-styles.util';

/**
 * The detail of the marker of a `@try` whose content is rendered.
 */
const CONTENT = '0';

/**
 * The detail of the marker of a `@try` whose `@catch` is rendered.
 */
const CATCH = '1';

/**
 * Renders a `@try` block on the server: its content, or, when it throws, its `@catch` with the error, as in JavaScript,
 * between the markers the browser finds the block by, `<!--xd-t:0-->…<!--/xd-t-->` for the content and
 * `<!--xd-t:1-->…<!--/xd-t-->` for the `@catch`, the closing one left out for the last node of its parent. The content is rendered into an output of its own, dropped when it
 * throws, the code of the components it renders included, and the `@catch` is written into the node the content was
 * (see `ServerRuntime.parent`), also when the content throws in the light DOM of a component. The error of the `@catch`
 * goes through; a promise of an asynchronous structural directive rejecting later is not caught. The parts rendered later
 * that the content started before throwing cannot be stopped: they run, and their failure is ignored.
 *
 * A component of the content waiting for its resources renders its template later, once they settle: what it throws is
 * caught all the same, as a browser catches it in its first render, inside the `@try`, so the block is written once those
 * parts settle, its `@catch` rendered later when one threw (see {@link _renderInTry}). Not a component reached in a part
 * rendered later anyway (an asynchronous structural directive, a component waiting for its injector), which a browser
 * renders out of the `@try` too. The `@catch` renders outside of the block: what it throws reaches the outer one. The
 * values of the resources of the content are transferred only when the block writes it (see
 * `ServerTryBlock.transferable`).
 *
 * The content and the `@catch` are functions of the module of the template, called with the component as `this`, the
 * output and the context of the scope holding the block, and, for the `@catch`, the error.
 *
 * @param out - The output.
 * @param context - The runtime context of the scope holding the block.
 * @param content - Renders the content into an output.
 * @param fallback - Renders the `@catch` into an output, with the error the content threw.
 * @param last - Whether the block is the last node of its parent, written without the marker closing it, as the client
 *   renders it without anchor.
 * @throws The error of the `@catch`.
 */
export function _ssrTry(out: ServerOutput, context: _Context, content: (this: unknown, output: ServerOutput, context: _Context) => void, fallback: (this: unknown, output: ServerOutput, context: _Context, error: unknown) => void, last = false): void {
  const component = context[_COMPONENT];
  const runtime = _getComponentRuntime() as Partial<ServerRuntime>;
  const { parent, styles } = runtime;
  // Outside of a page (the helpers called by themselves) nothing waits for resources
  const inPage = 'tryBlock' in runtime;
  const outer = runtime.tryBlock;
  const block: ServerTryBlock | undefined = inPage ? { waits: false, failed: false, error: undefined, transferable: [] } : undefined;
  if (inPage) {
    runtime.tryBlock = block;
  }

  let output: ServerOutput = [];
  let detail = CONTENT;
  try {
    content.call(component, output, context);
  } catch (error) {
    // Thrown in the light DOM of a component, the content left it as the parent
    if (parent) {
      runtime.parent = parent;
    }

    // The @catch renders outside of the block: what a component of it waiting for its resources throws reaches the outer
    // one, and the resources of the content dropped are not transferred, the HTML showing none of them
    if (inPage) {
      runtime.tryBlock = outer;
      block!.transferable = null;
    }

    // Its parts rendered later run all the same: their failure tells nothing of the page, which renders the @catch
    abandonOutput(output);
    output = [];
    detail = CATCH;
    fallback.call(component, output, context, error);
  } finally {
    if (inPage) {
      runtime.tryBlock = outer;
    }
  }

  if (detail === CONTENT && block?.waits) {
    // Written once the parts waiting for resources settle: the @catch, when one threw, waits likewise for an outer @try
    if (outer) {
      outer.waits = true;
    }

    const content = output;
    out.push(settle(content).then(() => {
      if (block.failed) {
        block.transferable = null;
        return renderCatch(runtime, outer, styles, parent as ServerParentNode, output => fallback.call(component, output, context, block.error), last);
      }

      handOver(runtime as ServerRuntime, block, outer);
      return writeBlock(CONTENT, content, last);
    }));
    return;
  }

  if (detail === CONTENT && block) {
    handOver(runtime as ServerRuntime, block, outer);
  }

  out.push(`<!--${_SSR_MARKERS.try}:${detail}-->`);
  for (let i = 0; i < output.length; i++) {
    out.push(output[i]);
  }

  if (!last) {
    out.push(`<!--/${_SSR_MARKERS.try}-->`);
  }
}

/**
 * Renders a part of the content of a `@try` rendered later (see {@link _ssrTry}): a component written once its resources
 * settle, or the `@catch` of a `@try` inside it. What it throws is told to the block, which writes its `@catch`, instead
 * of failing the page; outside any `@try` it goes through. The block is the innermost one while the part renders, so the
 * parts it starts tell it too.
 *
 * @param runtime - The runtime of the page.
 * @param block - The `@try` holding the part, captured when the part was started; `undefined` for none.
 * @param render - Renders the part.
 * @returns The output of the part, empty when it threw in a `@try`.
 */
export function _renderInTry(runtime: Partial<ServerRuntime>, block: ServerTryBlock | undefined, render: () => ServerOutput): ServerOutput {
  const previous = runtime.tryBlock;
  runtime.tryBlock = block;
  try {
    return render();
  } catch (error) {
    if (!block) {
      throw error;
    }

    // The first error is the one of the @catch, as the browser stops the render at the first one
    if (!block.failed) {
      block.failed = true;
      block.error = error;
    }

    return [];
  } finally {
    runtime.tryBlock = previous;
  }
}

/**
 * Hands the resources the content of a `@try` was written with over to the outer block, or to the page, once the block
 * writes its content (see `ServerTryBlock.transferable`).
 *
 * @param runtime - The runtime of the page.
 * @param block - The block.
 * @param outer - The `@try` around it, if any.
 */
function handOver(runtime: ServerRuntime, block: ServerTryBlock, outer: ServerTryBlock | undefined): void {
  const resources = block.transferable!;
  for (let i = 0; i < resources.length; i++) {
    _addTransferable(runtime, outer, resources[i]);
  }
}

/**
 * Writes a `@try` between its markers (see {@link _ssrTry}).
 *
 * @param detail - What it renders: {@link CONTENT} or {@link CATCH}.
 * @param output - The output of what it renders.
 * @param last - Whether the block is the last node of its parent, written without the marker closing it.
 * @returns The output of the block.
 */
function writeBlock(detail: string, output: ServerOutput, last: boolean): ServerOutput {
  const written: ServerOutput = [`<!--${_SSR_MARKERS.try}:${detail}-->`];
  for (let i = 0; i < output.length; i++) {
    written.push(output[i]);
  }

  if (!last) {
    written.push(`<!--/${_SSR_MARKERS.try}-->`);
  }

  return written;
}

/**
 * Renders the `@catch` of a `@try` whose content threw in a part rendered later (see {@link _ssrTry}), in the node the
 * content was and the styles of its tree, telling an outer `@try` what it throws; nothing once the page is over.
 *
 * @param runtime - The runtime of the page.
 * @param outer - The `@try` around the block, if any.
 * @param styles - The inline styles of the tree of the block.
 * @param parent - The node the block is written into.
 * @param render - Renders the `@catch` into an output.
 * @param last - Whether the block is the last node of its parent.
 * @returns The output of the block.
 */
function renderCatch(runtime: Partial<ServerRuntime>, outer: ServerTryBlock | undefined, styles: ServerRuntime['styles'] | undefined, parent: ServerParentNode, render: (output: ServerOutput) => void, last: boolean): ServerOutput {
  if (runtime.ended) {
    return [];
  }

  return _renderInTry(runtime, outer, () => writeBlock(CATCH, renderLater([], output => _runOnServer(runtime as ServerRuntime, () => _renderInTree(styles, parent, () => render(output)))), last));
}

