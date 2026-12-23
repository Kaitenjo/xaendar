import type { Style } from '../../../../types/style.type';
import { toComponentClassName } from '../../../../utils/component-class-name/component-class-name.utils';
import { NEW_SOURCE_LOCALE, NEW_TRANSLATION } from '../i18n-config/i18n-config';

/**
 * Generates the class of the root component of a project speaking every language in one build (`xd new --i18n runtime`), whose
 * template shows a button for each: with a router the button leads to the same page under the path of the language
 * (`switchBase`), else it changes the language (`setLocale`) and remembers it, in a cookie the server reads or, in a project
 * rendering in the browser only, in the storage `bootstrap.ts` reads.
 *
 * @param componentName - The selector of the root component.
 * @param style - The extension of its stylesheet.
 * @param routed - Whether the project has a router.
 * @param server - Whether the project renders its pages on the server too.
 * @returns The source of the module of the component.
 */
export function runtimeRootTs(componentName: string, style: Style, routed: boolean, server: boolean): string {
  return `import { CustomElement, WebComponent } from '@xaendar/core';
${routed ? `import { Inject } from '@xaendar/di';
import { locale } from '@xaendar/i18n';
import { Router, switchBase } from '@xaendar/router';
` : `import { locale, setLocale } from '@xaendar/i18n';
`}
@WebComponent({
  selector: '${componentName}',
  styleUrl: './${componentName}.xd.component.${style}',
  templateUrl: './${componentName}.xd.component.html'
})
export class ${toComponentClassName(componentName)} extends CustomElement {
  /**
   * The languages of xaendar.json, each with the name it gives itself.
   */
  public readonly languages = [
    { tag: '${NEW_SOURCE_LOCALE}', name: 'English' },
    { tag: '${NEW_TRANSLATION.locale}', name: 'Italiano' }
  ];

  /**
   * The language shown.
   */
  public readonly locale = locale;
${routed ? `
  @Inject(Router)
  public accessor router!: Router;

  /**
   * Shows the page in another language: its path is the same under the prefix of the language, and the page stays.
   *
   * @param tag - The language.
   */
  public async choose(tag: string): Promise<void> {
    await switchBase(this.router, tag);
  }` : `
  /**
   * Shows the page in another language, and remembers it for ${server ? 'the next pages the server renders' : 'the next visit'}.
   *
   * @param tag - The language.
   */
  public async choose(tag: string): Promise<void> {
    await setLocale(tag);
    ${server ? 'document.cookie = `locale=${tag}; path=/; max-age=31536000; samesite=lax`;' : 'localStorage.setItem(\'locale\', tag);'}
  }`}
}
`;
}
