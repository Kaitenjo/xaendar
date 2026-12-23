import type { I18nConfig } from '../../types/i18n-config.type';
import type { I18nTools } from '../../types/i18n-tools.type';
import type { XaendarProject } from '../../types/xaendar-project.type';
import { I18nCommandError, loadI18nTools } from '../i18n-tools/i18n-tools.utils';
import { enterProject, readI18nConfig } from '../xaendar-config/xaendar-config.utils';

/**
 * Runs a command of the messages in the project holding the working directory (see `enterProject`): it finds the `i18n`
 * section of its `xaendar.json` and loads the tools of the messages the project installs, then runs the command with them.
 * What the user can fix (no project, no section, `@xaendar/i18n` not installed, a catalog that cannot be read) is printed as
 * the error of the command and sets the exit code to `1`, as a command that returns `false` does.
 *
 * @param run - The command: it is given the project, its configuration of the messages and the tools, and tells whether it
 *   succeeded.
 * @returns A promise resolving once the command ends.
 */
export async function runI18nCommand(run: (project: XaendarProject, config: I18nConfig, tools: I18nTools) => Promise<boolean> | boolean): Promise<void> {
  try {
    const project = enterProject();
    if (!project) {
      throw new I18nCommandError('No xaendar.json found: run the command inside a project.');
    }

    const config = readI18nConfig(project.dir);
    if (!config) {
      throw new I18nCommandError(`${project.configPath} has no i18n section: add { "i18n": { "sourceLocale": "en", "locales": { "it": "locale/messages.it.json" } } }.`);
    }

    if (!await run(project, config, await loadI18nTools(project.dir))) {
      process.exitCode = 1;
    }
  } catch (error) {
    if (!(error instanceof I18nCommandError)) {
      throw error;
    }

    console.error(`✖  ${error.message}`);
    process.exitCode = 1;
  }
}
