import type { ExtensionNode } from '@xaendar/compiler';
import type { ServerTransitionFunction } from './server-transition-function.type';

/**
 * The function an extension gives to render one of its nodes on the server (`serverGenerator`): a state of the server
 * generator, as the ones of the nodes of the compiler are, which the generator finds by the extension and the kind of the
 * node. Its `ServerTransitionResult` and the `ServerParent` it receives are the ones of the states of the compiler.
 *
 * `@xaendar/compiler` types `serverGenerator` loosely, as it does not depend on this package: an extension written in
 * TypeScript types its functions with this type, which its object accepts as it is.
 */
export type ServerExtensionFunction = ServerTransitionFunction<ExtensionNode>;
