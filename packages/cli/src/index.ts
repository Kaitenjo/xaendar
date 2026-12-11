#!/usr/bin/env node
import { program } from 'commander';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { addCommand } from './commands/add/add.command';
import { buildCommand } from './commands/build/build.command';
import { generateCommand } from './commands/generate/generate.command';
import { newCommand } from './commands/new/new.command';
import { prerenderCommand } from './commands/prerender/prerender.command';
import { startCommand } from './commands/start/start.command';
import { testCommand } from './commands/test/test.command';

const version = JSON.parse(readFileSync(resolve(import.meta.filename, '..', '../package.json'), 'utf-8')).version;

program
  .name('xd')
  .description('Xaendar CLI')
  .version(version);

program.addCommand(generateCommand());
program.addCommand(addCommand());
program.addCommand(newCommand());
program.addCommand(startCommand());
program.addCommand(buildCommand());
program.addCommand(prerenderCommand());
program.addCommand(testCommand());

/*
  A failure of the file system (a folder the user may not write in, a file a command reads that is missing, a path
  leading through a file) is an error of the command, printed as the other ones: its stack tells the user nothing.
  Any other error is a defect, thrown with its stack.
*/
program.parseAsync().catch((error: unknown) => {
  if (!(error instanceof Error) || typeof (error as NodeJS.ErrnoException).syscall !== 'string') {
    throw error;
  }

  console.error(`✖  ${error.message}`);
  process.exit(1);
});
