import { type Command, program } from 'commander';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { handleCommandFailure } from './utils/command-failure/command-failure.utils';
import { findProjectCli } from './utils/project-cli/project-cli.utils';

/**
 * The commands, in the order the help lists them: the names each one is run with, its aliases included, and what loads it.
 *
 * N.B. Deliberate: a command is imported only when it runs. Vite, Vitest, Babel and TypeScript, which some of them
 * import, take half a second to load: a command needing none of them would wait for all.
 */
const COMMANDS: ReadonlyArray<{ names: readonly string[], load: () => Promise<Command> }> = [
  { names: ['generate', 'g'], load: async () => (await import('./commands/generate/generate.command')).generateCommand() },
  { names: ['add', 'a'], load: async () => (await import('./commands/add/add.command')).addCommand() },
  { names: ['new'], load: async () => (await import('./commands/new/new.command')).newCommand() },
  { names: ['start', 's'], load: async () => (await import('./commands/start/start.command')).startCommand() },
  { names: ['build', 'b'], load: async () => (await import('./commands/build/build.command')).buildCommand() },
  { names: ['prerender', 'p'], load: async () => (await import('./commands/prerender/prerender.command')).prerenderCommand() },
  { names: ['preview'], load: async () => (await import('./commands/preview/preview.command')).previewCommand() },
  { names: ['test', 't'], load: async () => (await import('./commands/test/test.command')).testCommand() },
  { names: ['extract-i18n'], load: async () => (await import('./commands/extract-i18n/extract-i18n.command')).extractI18nCommand() },
  { names: ['import-i18n'], load: async () => (await import('./commands/import-i18n/import-i18n.command')).importI18nCommand() },
  { names: ['language-server'], load: async () => (await import('./commands/language-server/language-server.command')).languageServerCommand() },
  { names: ['update'], load: async () => (await import('./commands/update/update.command')).updateCommand() }
];

/*
  The CLI of the project runs the command when it has one of its own (see `findProjectCli`): its module reads the same
  arguments. But for `update`, which the one of the project, to be replaced, may not have or do as the new one does.
*/
const projectCli = process.argv[2] === 'update' ? undefined : findProjectCli(import.meta.filename);
const command = projectCli ? import(pathToFileURL(projectCli).href) : runCommand(process.argv[2]);
command.catch(handleCommandFailure);

/**
 * Runs the command the arguments of the process name.
 *
 * @param name - The first argument: a command, an alias of one, an option or nothing.
 */
async function runCommand(name: string | undefined): Promise<void> {
  program
    .name('xd')
    .description('Xaendar CLI')
    .version(JSON.parse(readFileSync(resolve(import.meta.filename, '..', '../package.json'), 'utf-8')).version);

  const commands = await loadCommands(name);
  for (let i = 0; i < commands.length; i++) {
    program.addCommand(commands[i]);
  }

  await program.parseAsync();
}

/**
 * Loads the commands the program needs to answer: the one asked, none for the version, and every one for anything else,
 * the help, which lists them, and a name that is none of them, for which the closest one is suggested.
 *
 * @param name - The first argument of the process.
 * @returns The commands.
 */
async function loadCommands(name: string | undefined): Promise<Command[]> {
  if (name === '--version' || name === '-V') {
    return [];
  }

  const asked = COMMANDS.find(({ names }) => names.includes(name!));
  return asked ? [await asked.load()] : Promise.all(COMMANDS.map(({ load }) => load()));
}
