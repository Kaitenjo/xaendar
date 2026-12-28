import { describe, expect, it } from 'vitest';
import { i18nRootHtml } from '../i18n-root-html/i18n-root-html';
import { runtimeRootHtml } from './runtime-root-html';

describe('runtimeRootHtml()', () => {
  it.each([true, false])('adds a button for each language to the template of a project with i18n (with a router: %s)', routed => {
    const content = runtimeRootHtml('my-app-root', routed);
    const nav = /<nav [\s\S]+<\/nav>\n/.exec(content)![0];

    expect(content.replace(nav, '')).toBe(i18nRootHtml('my-app-root', routed));
    expect(nav).toContain('i18n.aria-label="');
    expect(nav).toContain('@for (language of languages; track language.tag)');
    expect(nav).toContain('aria-pressed="{language.tag === locale()}" (click)="choose(language.tag)"');
  });
});
