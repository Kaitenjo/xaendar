import type { Server } from 'node:http';

/**
 * Starts the server of an application rendered on the server, in production, and keeps it running: an error thrown in a timer or in
 * the listener of an event, or a rejection nothing handles, such as the one of a promise a component forgets, is written on the
 * console where Node would end the process, and the page of one visitor never stops the server for the others. A server that
 * cannot start, its port taken, ends the process with the code 1.
 *
 * @param server - The server.
 * @param port - The port it listens on.
 */
export function startServer(server: Server, port: number): void {
  process.on('unhandledRejection', error => console.error(error));
  process.on('uncaughtException', error => console.error(error));
  server.on('error', error => {
    console.error(error);
    process.exit(1);
  });
  server.listen(port, () => console.log(`Listening on http://localhost:${port}`));
}
