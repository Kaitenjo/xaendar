import { WebComponent } from '@xaendar/core';
import { computed } from '@xaendar/reactivity';
import { translate } from '../../../core/i18n/i18n.utils';
import { PageElement } from '../../page-element';
import { CHANGE_TYPES, type ChangeType, RELEASES } from './changelog.data';

/**
 * A release as the page shows it.
 */
type ReleaseView = {
  /**
   * The version.
   */
  version: string;
  /**
   * The day of the release, in the current language.
   */
  date: string;
  /**
   * The changes of each kind, in the order of `CHANGE_TYPES`, the kinds without changes left out.
   */
  groups: Array<{
    /**
     * The kind of change.
     */
    type: ChangeType;
    /**
     * The title of the kind, in the current language.
     */
    title: string;
    /**
     * The changes: the packages they are in, named, and what changes, in HTML, in the current language.
     */
    changes: Array<{ packages: string, html: string }>;
  }>;
};

/**
 * The "Changelog" page: the changes of each release of the packages, the latest first, from `changelog.json`.
 */
@WebComponent({
  selector: 'page-reference-changelog',
  styleUrl: '../../page.css',
  templateUrl: './changelog.xd.component.html'
})
export class ReferenceChangelogPage extends PageElement {
  /**
   * The releases, in the current language.
   */
  public readonly releases = computed(() => this._computeReleases());

  /**
   * The prefix of the keys of the texts of the page in the messages.
   */
  private readonly _textsKey = 'pages.reference.changelog';

  /**
   * Computes the value of `releases`.
   *
   * @returns The releases, the latest first.
   */
  private _computeReleases(): ReleaseView[] {
    const lang = this.router.lang();
    const messages = this.i18n.translations();
    const dates = new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' });
    return RELEASES.map(release => ({
      version: release.version,
      date: dates.format(new Date(release.date)),
      groups: CHANGE_TYPES
        .map(type => ({
          type,
          title: translate(messages, `${this._textsKey}.types.${type}`),
          changes: release.changes.filter(change => change.type === type).map(change => ({
            packages: change.packages.map(target => this._labelOf(messages, target)).join(', '),
            html: lang === 'it' ? change.it : change.en
          }))
        }))
        .filter(group => group.changes.length)
    }));
  }

  /**
   * Names a package as its users know it.
   *
   * @param messages - The texts of the current language.
   * @param target - A folder of `packages/`, or `claude-plugin`.
   * @returns Its name.
   */
  private _labelOf(messages: unknown, target: string): string {
    switch (target) {
      case 'claude-plugin':
      case 'vscode-client':
        return translate(messages, `${this._textsKey}.packages.${target}`);
      // Published without the scope of the others, as `npm create` wants it
      case 'create-xaendar':
        return target;
      default:
        return `@xaendar/${target}`;
    }
  }
}
