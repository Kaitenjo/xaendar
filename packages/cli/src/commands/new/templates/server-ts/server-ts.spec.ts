import { describe, expect, it } from 'vitest';
import { serverTs } from './server-ts';

describe('serverTs()', () => {
  it('answers with the handler of common, from the folder of the build, and the root component when a page fails', () => {
    const content = serverTs('my-app-root');

    expect(content).toContain('import { createRequestHandler, startServer } from \'@xaendar/common/node\';');
    expect(content).toContain('  dist: resolve(import.meta.dirname, \'dist\'),');
    expect(content).toContain('  fallback: \'<my-app-root></my-app-root>\'');
  });

  it('closes a connection nothing crosses for a minute, and listens on the port asked for', () => {
    const content = serverTs('my-app-root');

    expect(content).toContain('createServer(handler).setTimeout(60_000);');
    expect(content).toContain('startServer(server, Number(process.env.PORT ?? 3000));');
  });
});
