import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { readPackedPackages } from '../lib/packed-packages.ts';

/**
 * The registry the `npm` of the specs talks to: the file `registry.json` at the root of the repository of the test.
 */
export type Registry = {
  /**
   * The packages it has, by name: the users their versions were published by.
   */
  packages: Record<string, string[]>;

  /**
   * The candidates, under the tag `next`, by the name of their package: the user each was published by.
   */
  candidates: Record<string, string>;

  /**
   * The tags the versions were published under, `@xaendar/core@1.6.0`.
   */
  tags: Record<string, string>;

  /**
   * The trusted publishers, by the name of their package.
   */
  publishers: Record<string, Array<{ id: string, repository: string, file: string, environment: string, permissions: string[] }>>;

  /**
   * The versions staged.
   */
  staged: Array<{ id: string, packageName: string, version: string }>;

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
 * Reads the `package.json` of the folder npm runs in.
 *
 * @returns The name and the version of the package.
 */
function readPackageJson(): { name: string, version: string } {
  return JSON.parse(readFileSync('package.json', 'utf-8')) as { name: string, version: string };
}

/**
 * Runs the commands about what the registry lets be published: the publication tried with `--dry-run`, `view` for the
 * users of the versions, `trust` and `stage`. Of the output of npm only what the scripts read is there.
 *
 * @param registry - The registry, written once the command has run.
 * @param registryPath - The path of the registry.
 * @param command - The command.
 * @param args - Its arguments.
 */
function prepare(registry: Registry, registryPath: string, command: string, args: readonly string[]): void {
  const { packages, candidates, publishers, staged, errors, commands } = registry;
  const local = command === 'publish' || args[0] === 'publish' ? readPackageJson() : undefined;
  const line = [command, ...local ? [...command === 'stage' ? args.slice(0, 1) : [], local.name] : args.filter(argument => !argument.startsWith('--'))].join(' ');
  commands.push(line);
  const error = errors[line]?.shift();
  let output = '';
  let missing = false;
  if (!error) {
    const name = local?.name ?? args[1];
    switch (command === 'publish' || command === 'view' ? command : `${command} ${args[0]}`) {
      case 'publish':
        output = publishers[name]?.length ? '' : 'warn';
        break;

      case 'view': {
        const at = args[0].lastIndexOf('@');
        const target = args[0].slice(0, at);
        // As npm does: the range of every version leaves the candidates out
        const users = args[0].slice(at + 1) === 'next' ? candidates[target] && [candidates[target]] : packages[target];
        missing = !users;
        // As npm does: one value alone is not in an array
        output = JSON.stringify(users?.length === 1 ? users[0] : users);
        break;
      }

      case 'trust list':
        // As npm does: one object after the other
        output = (publishers[name] ?? []).map(publisher => `\n${JSON.stringify(publisher, null, 2)}\n`).join('');
        break;

      case 'trust revoke':
        publishers[name] = publishers[name].filter(({ id }) => id !== args[args.indexOf('--id') + 1]);
        break;

      case 'trust github':
        missing = !packages[name];
        (publishers[name] ??= []).push({ id: `new-${name}`, repository: args[args.indexOf('--repo') + 1], file: args[args.indexOf('--file') + 1], environment: args[args.indexOf('--env') + 1], permissions: args.includes('--allow-publish') ? ['createPackage'] : [] });
        break;

      case 'stage publish':
        packages[name] ??= ['owner'];
        staged.push({ id: `staged-${name}`, packageName: name, version: local!.version });
        break;

      case 'stage list':
        output = JSON.stringify(staged);
        break;

      case 'stage reject':
        registry.staged = staged.filter(({ id }) => id !== name);
        break;
    }
  }

  writeFileSync(registryPath, JSON.stringify(registry));
  if (error || missing) {
    fail(error ?? 'E404', 'The registry fails');
  }

  if (output === 'warn') {
    console.error('npm warn publish This command requires you to be logged in to https://registry.npmjs.org/ (dry-run)');
  } else if (output) {
    console.log(output);
  }
}

/**
 * Runs, in the place of `npm`, a command of the scripts of the release: `whoami`, `view`, `publish`, `stage` and
 * `trust` as npm 12 with a {@link Registry}, any other one printing itself.
 *
 * @param registryPath - The path of the registry.
 * @param command - The command.
 * @param args - Its arguments.
 */
function npm(registryPath: string, command: string, ...args: string[]): void {
  const registry: Registry = { packages: {}, candidates: {}, tags: {}, publishers: {}, staged: [], accepted: {}, delays: {}, errors: {}, commands: [], ...existsSync(registryPath) ? JSON.parse(readFileSync(registryPath, 'utf-8')) as Partial<Registry> : {} };
  const { accepted, delays, errors, commands, tags } = registry;
  if (command === 'trust' || command === 'stage' || args.includes('--dry-run') || args.includes('_npmUser')) {
    return prepare(registry, registryPath, command, args);
  }

  let target = args.find(argument => !argument.startsWith('--'))!;
  if (command === 'publish') {
    // The tarball given, one of the folder of the release
    const { name, version } = readPackedPackages().find(({ file }) => file === target)!.packageJson;
    target = `${name}@${version}`;
  }

  commands.push(`${command} ${target}`);
  const error = errors[`${command} ${target}`]?.shift();
  const missing = accepted[target];
  if (!error && command === 'view' && missing) {
    accepted[target]--;
  } else if (!error && command === 'publish') {
    accepted[target] ??= delays[target] ?? 0;
    tags[target] ??= args.find(argument => argument.startsWith('--tag='))?.slice('--tag='.length) ?? 'latest';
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
