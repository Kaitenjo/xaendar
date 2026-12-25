import type { StorybookConfig as BaseConfig } from 'storybook/internal/types';
import type { UserConfig } from 'vite';

/**
 * The default export of `.storybook/main.ts`.
 */
export type StorybookConfig = BaseConfig & {
  /**
   * What builds and renders the stories.
   */
  framework: '@xaendar/storybook' | { name: '@xaendar/storybook' };
  /**
   * Changes the configuration of Vite, which already holds the plugins of the project.
   */
  viteFinal?: (config: UserConfig, options: { configType?: 'DEVELOPMENT' | 'PRODUCTION' }) => UserConfig | Promise<UserConfig>;
};
