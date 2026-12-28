import { i18nRootHtml } from '../i18n-root-html/i18n-root-html';

/**
 * Generates the template of the root component of a project speaking every language in one build (`xd new --i18n runtime`):
 * the one of a project with `i18n` (see `i18nRootHtml`), with a button for each language before its messages.
 *
 * @param componentName - The selector of the root component, shown in the placeholder its spec reads.
 * @param routed - Whether the project has a router, whose outlet the root component holds.
 * @returns The HTML template.
 */
export function runtimeRootHtml(componentName: string, routed: boolean): string {
  const [placeholder, ...rest] = i18nRootHtml(componentName, routed).split('\n');
  return `${placeholder}
<nav aria-label="Language" i18n.aria-label="Label of the buttons changing the language">
  @for (language of languages; track language.tag) {
    <button type="button" lang="{language.tag}" aria-pressed="{language.tag === locale()}" (click)="choose(language.tag)">{language.name}</button>
  }
</nav>
${rest.join('\n')}`;
}
