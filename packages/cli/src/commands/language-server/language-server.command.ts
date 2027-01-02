import { Command } from 'commander';

/**
 * Creates the `language-server` command, which the editors run to check and complete the templates.
 *
 * N.B. Deliberate: it writes nothing on the standard output, which carries the messages of the server alone, and enters no
 * project: the editor tells the folders it opens.
 *
 * @returns The configured command.
 */
export function languageServerCommand(): Command {
  return new Command('language-server')
    .description('Start the language server of the templates, for an editor')
    // The editors add arguments of their own: --stdio, --clientProcessId=<pid>
    .allowUnknownOption()
    .allowExcessArguments()
    .action(async () => {
      if (process.stdin.isTTY) {
        console.error('✖  An editor starts this command and talks to it: see https://xaendar.eu/en/tools/language-service');
        process.exitCode = 1;
        return;
      }

      // The server reads its transport from the arguments of the process
      if (!process.argv.includes('--stdio')) {
        process.argv.push('--stdio');
      }

      const { startLanguageServer } = await import('@xaendar/language-server');
      startLanguageServer();
    });
}
