import { describe, expect, it } from 'vitest';
import { i18nRootHtml } from './i18n-root-html';

describe('i18nRootHtml()', () => {
  it('keeps the placeholder its spec reads, a message marked with i18n and a plural', () => {
    const html = i18nRootHtml('my-app-root', false);

    expect(html).toContain('<p>my-app-root works!</p>');
    expect(html).toContain('<h1 i18n="Title of the welcome page">Welcome to Xaendar!</h1>');
    expect(html).toContain('@plural (unread, \'Number of new messages\') {');
    expect(html).not.toContain('<xd-router-outlet');
  });

  it('ends with the outlet of the router of a project having one', () => {
    expect(i18nRootHtml('my-app-root', true).endsWith('<xd-router-outlet />\n')).toBe(true);
  });
});
