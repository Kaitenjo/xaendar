import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `settings.service.ts`, a service telling with a signal that it is set up, shown by the "Initializers and
 * rendering" page.
 */
export const READY_SERVICE: SourceFile = {
  name: 'settings.service.ts',
  lang: 'ts',
  code: `import { signal } from '@xaendar/core/signals';
import { inject } from '@xaendar/di';
import type { Settings } from './settings';
import { API_URL } from './tokens';

export class SettingsService {
  /**
   * The settings, undefined until loaded: the components reading them follow the signal.
   */
  public readonly settings = signal<Settings | undefined>(undefined);
  private readonly _url = inject(API_URL);

  /**
   * Called by an initializer of the element giving the service.
   */
  public async load(): Promise<void> {
    const response = await fetch(\`\${this._url}/settings\`);
    this.settings.set(await response.json());
  }
}`
};
