import type { Server } from 'node:http';

/**
 * Starts the server of an application rendered on the server, in production, and keeps it running: a rejection nothing handles,
 * such as the one of a promise a component forgets, is written on the console where Node would end the process, and the page of
 * one visitor never stops the server for the others.
 *
 * @param server - The server.
 * @param port - The port it listens on.
 */
export function startServer(server: Server, port: number): void {
  process.on('unhandledRejection', error => console.error(error));
  server.listen(port, () => console.log(`Listening on http://localhost:${port}`));
}
