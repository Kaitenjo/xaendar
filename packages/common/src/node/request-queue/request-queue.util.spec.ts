import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { describe, expect, it, vi } from 'vitest';
import { createRequestQueue } from './request-queue.util';

/**
 * Creates a connection, which destroying marks as closed.
 *
 * @returns The socket.
 */
function createSocket() {
  const socket = { destroyed: false, destroy: vi.fn(() => void (socket.destroyed = true)) };
  return socket;
}

/**
 * Asks the queue for the turn of a request of a connection.
 *
 * @param wait - The queue.
 * @param socket - The connection.
 * @returns Its response, and what its turn was once it came.
 */
function ask(wait: ReturnType<typeof createRequestQueue>, socket: ReturnType<typeof createSocket>) {
  const response = new EventEmitter();
  const turn = vi.fn();
  void wait({ socket } as unknown as IncomingMessage, response as ServerResponse).then(turn);
  return { response, turn };
}

/**
 * Lets the promises resolved go on.
 */
const settle = () => new Promise(resolve => setImmediate(resolve));

describe('createRequestQueue()', () => {
  it('answers a request once the response before it on its connection closed, the other connections not waiting', async () => {
    const wait = createRequestQueue();
    const socket = createSocket();
    const [first, second, third, other] = [ask(wait, socket), ask(wait, socket), ask(wait, socket), ask(wait, createSocket())];

    await settle();
    expect([first, second, third, other].map(({ turn }) => turn.mock.calls)).toEqual([[[true]], [], [], [[true]]]);
    first.response.emit('close');
    await settle();
    expect([second, third].map(({ turn }) => turn.mock.calls)).toEqual([[[true]], []]);
  });

  it('answers no request of a connection closed while it waited', async () => {
    const wait = createRequestQueue();
    const socket = createSocket();
    const first = ask(wait, socket);
    const second = ask(wait, socket);
    socket.destroy();
    first.response.emit('close');

    await settle();
    expect(second.turn).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('closes a connection with more than a hundred requests waiting, not one that sent as many over time', async () => {
    const wait = createRequestQueue();
    const [patient, flooding] = [createSocket(), createSocket()];
    for (let i = 0; i < 300; i++) {
      ask(wait, patient).response.emit('close');
      await settle();
    }

    for (let i = 0; i < 101; i++) {
      ask(wait, flooding);
    }

    expect(patient.destroy).not.toHaveBeenCalled();
    expect(flooding.destroy).toHaveBeenCalledOnce();
  });
});
