import type { MessageNode } from '../../types/message-node.type';
import type { MessageShape } from '../../types/message-shape.type';

/**
 * Tells what a message may hold in some language, and in each of its elements: a translation may write an interpolation or an
 * element inside an element that does not hold it in the source, and the template needs a place for it there.
 *
 * @example
 * // <1>{name}</1> <2/> and its translation <1><2/> {name}</1>
 * mergeMessageShapes([parseMessage(source), parseMessage(translation)]);
 * // { names: {}, elements: { 1: { names: { name }, elements: { 2 } }, 2: {} } }
 *
 * @param messages - The source and the translations, as `parseMessage` reads them.
 * @returns What they hold, in the order it is first written.
 */
export function mergeMessageShapes(messages: ReadonlyArray<readonly MessageNode[]>): MessageShape {
  const shape = createShape();
  for (let i = 0; i < messages.length; i++) {
    merge(messages[i], shape);
  }

  return shape;
}

/**
 * Adds what some parts of a message write to what it may hold.
 *
 * @param nodes - The parts.
 * @param shape - What the message, or the element holding the parts, may hold.
 */
function merge(nodes: readonly MessageNode[], shape: MessageShape): void {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    switch (node.kind) {
      case 'text':
        break;

      case 'argument':
        shape.names.add(node.name);
        break;

      case 'element': {
        let element = shape.elements.get(node.name);
        if (!element) {
          element = createShape();
          shape.elements.set(node.name, element);
        }

        merge(node.children, element);
        break;
      }

      default:
        // Any branch may be shown, in the same place
        for (let j = 0; j < node.branches.length; j++) {
          merge(node.branches[j].nodes, shape);
        }
    }
  }
}

/**
 * Creates the shape of what holds nothing.
 *
 * @returns The shape.
 */
function createShape(): MessageShape {
  return { names: new Set(), elements: new Map() };
}
