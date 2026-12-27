import { SERVER } from '../../../tools/ssr/deployment/deployment.snippets';
import type { ApiPackage } from '../api.data';

/**
 * The symbols of `@xaendar/common/node`.
 */
export const COMMON_NODE_API: ApiPackage = {
  name: '@xaendar/common/node',
  symbols: [
    {
      name: 'createRequestHandler',
      kind: 'function',
      signature: 'function createRequestHandler(options: RequestHandlerOptions): Promise<RequestHandler>',
      usage: [{ key: 'server', snippets: [SERVER] }],
      guides: ['tools/ssr/deployment']
    },
    {
      name: 'startServer',
      kind: 'function',
      signature: 'function startServer(server: Server, port: number): void',
      guides: ['tools/ssr/deployment']
    },
    {
      name: 'getBasePath',
      kind: 'function',
      signature: 'function getBasePath(template: string): string',
      guides: ['tools/ssr/deployment']
    },
    {
      name: 'RequestHandlerOptions',
      kind: 'type',
      signature: 'type RequestHandlerOptions = {\n  readonly dist: string;\n  readonly fallback: string;\n};',
      members: [
        {
          name: 'dist',
          group: 'properties',
          signature: 'readonly dist: string'
        },
        {
          name: 'fallback',
          group: 'properties',
          signature: 'readonly fallback: string'
        }
      ]
    },
    {
      name: 'RequestHandler',
      kind: 'type',
      signature: 'type RequestHandler = (request: IncomingMessage, response: ServerResponse) => Promise<void>'
    }
  ]
};
