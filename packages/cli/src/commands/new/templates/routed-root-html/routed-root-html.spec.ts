import { describe, expect, it } from 'vitest';
import { routedRootHtml } from './routed-root-html';

describe('routedRootHtml()', () => {
  it('keeps the placeholder the spec of the root component reads, above the outlet of the pages', () => {
    expect(routedRootHtml('my-app-root')).toBe('<p>my-app-root works!</p>\n<xd-router-outlet />\n');
  });
});
