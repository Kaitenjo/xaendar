import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Answers a request of a server of `node:http`, never rejecting: what fails is written on the console and answered with a `500`.
 */
export type RequestHandler = (request: IncomingMessage, response: ServerResponse) => Promise<void>;
