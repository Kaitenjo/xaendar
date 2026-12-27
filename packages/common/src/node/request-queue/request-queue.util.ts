import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Socket } from 'node:net';

/**
 * The requests a connection may have waiting for the ones before them: more than any client sends together, browsers and proxies
 * sending one at a time.
 */
const MAX_WAITING = 100;

/**
 * What the queue keeps of a connection: how many of its requests wait, and the end of its last response.
 */
type Connection = { waiting: number, last?: Promise<void> };

/**
 * Creates the queue answering one request at a time on each connection. HTTP/1.1 lets a client send its requests without waiting
 * for the answers (pipelining), which leave in that order: prepared together, thousands of them, sent in one packet of 64 KB by a
 * client reading none, would hold as many files and pages in memory. A connection with too many waiting is closed, since Node
 * reads requests as long as no answer is written.
 *
 * @returns The function waiting for the turn of a request, whose promise resolves to `false` when its connection closed meanwhile.
 */
export function createRequestQueue(): (request: IncomingMessage, response: ServerResponse) => Promise<boolean> {
  const connections = new WeakMap<Socket, Connection>();
  return async ({ socket }, response) => {
    let connection = connections.get(socket);
    if (!connection) {
      connection = { waiting: 0 };
      connections.set(socket, connection);
    }

    const { last } = connection;
    connection.last = new Promise(resolve => response.once('close', resolve));
    if (++connection.waiting > MAX_WAITING) {
      socket.destroy();
    }

    await last;
    connection.waiting--;
    return !socket.destroyed;
  };
}
