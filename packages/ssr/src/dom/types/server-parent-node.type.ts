import type { ServerDocument } from '../server-document/server-document';
import type { ServerHTMLElement } from '../server-html-element/server-html-element';
import type { ServerShadowRoot } from './server-shadow-root.type';

/**
 * A node of the server DOM the components are written into: the document of the page for its root, the shadow root of
 * the component rendering them, or the component whose light DOM holds them.
 */
export type ServerParentNode = ServerDocument | ServerShadowRoot | ServerHTMLElement;
