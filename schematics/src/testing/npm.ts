import { existsSync, readFileSync, writeFileSync } from 'node:fs';

/**
 * The registry the `npm` of the specs talks to: the file `registry.json` at the root of the repository of the test.
 */
export type Registry = {
  /**
   * The versions it accepted, `@xaendar/core@1.6.0`, each with how many times it still answers that there is none: npm
   * serves a version some time after accepting it.
   */
  accepted: Record<string, number>;

  /**
   * The number {@link accepted} gets for the versions published from now on, zero for the ones missing here.
   */
  delays: Record<string, number>;

  /**
   * The errors the next runs of a command end with, by command, `publish @xaendar/core@1.6.0`.
   */
  errors: Record<string, string[]>;

  /**
   * The commands run so far.
   */
  commands: string[];
};

/**
 * Prints an error as npm does and ends with it.
 *
 * @param code - The code of the error.
 * @param message - The error.
 */
function fail(code: string, message: string): never {
  console.error(`npm error code ${code}\nnpm error ${message}`);
  process.exit(1);
}

/**
 * Runs, in the place of `npm`, a command of the scripts of the release: `whoami`, `view` and `publish` as npm 12 with a
 * {@link Registry}, any other one printing itself.
 *
 * @param registryPath - The path of the registry.
 * @param command - The command.
 * @param args - Its arguments.
 */
function npm(registryPath: string, command: string, ...args: string[]): void {
  const registry: Registry = { accepted: {}, delays: {}, errors: {}, commands: [], ...existsSync(registryPath) ? JSON.parse(readFileSync(registryPath, 'utf-8')) as Partial<Registry> : {} };
  const { accepted, delays, errors, commands } = registry;
  let target = args[0];
  if (command === 'publish') {
    const { name, version } = JSON.parse(readFileSync('package.json', 'utf-8')) as { name: string, version: string };
    target = `${name}@${version}`;
  }

  commands.push(`${command} ${target}`);
  const error = errors[`${command} ${target}`]?.shift();
  const missing = accepted[target];
  if (!error && command === 'view' && missing) {
    accepted[target]--;
  } else if (!error && command === 'publish') {
    accepted[target] ??= delays[target] ?? 0;
  }

  writeFileSync(registryPath, JSON.stringify(registry));
  if (error) {
    fail(error, 'The registry fails');
  }

  switch (command) {
    case 'whoami':
      return console.log('owner');

    case 'view':
      return missing === 0 ? console.log(target.slice(target.lastIndexOf('@') + 1)) : fail('E404', `No match found for version of ${target}`);

    case 'publish':
      return missing === undefined ? console.log(`+ ${target}`) : fail('E403', `You cannot publish over the previously published versions: ${target.slice(target.lastIndexOf('@') + 1)}.`);

    default:
      return console.log(`npm ${[command, ...args].join(' ')}`);
  }
}

const [registryPath, command, ...args] = process.argv.slice(2);
npm(registryPath, command, ...args);
