import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism, totalmem } from 'node:os';
import { dirname, resolve } from 'node:path';

/**
 * The root of the repository.
 */
const repositoryRoot = resolve(import.meta.dirname, '../..');

/**
 * The entry point of the TypeScript compiler of the repository.
 */
const tscPath = createRequire(import.meta.url).resolve('typescript/bin/tsc');

/**
 * The output of the type-check of a project.
 */
type TypecheckResult = {
  /**
   * The name of the project.
   */
  name: string;
  /**
   * The errors printed by `tsc`, empty when the project type-checks.
   */
  output: string;
  /**
   * Whether `tsc` exited with errors.
   */
  failed: boolean;
};

/**
 * Type-checks a project with `tsc --noEmit`, collecting what it prints.
 *
 * @param name - The name of the project, printed with its result.
 * @param tsconfigPath - The path of the `tsconfig` of the project.
 * @returns The result of the type-check.
 */
function typecheck(name: string, tsconfigPath: string): Promise<TypecheckResult> {
  return new Promise(resolvePromise => {
    const child = spawn(process.execPath, [tscPath, '--noEmit', '--project', tsconfigPath], { cwd: dirname(tsconfigPath) });
    let output = '';
    child.stdout.on('data', chunk => output += chunk);
    child.stderr.on('data', chunk => output += chunk);
    // One the system killed, as it does when the memory is over, printed nothing
    child.on('close', (code, signal) => resolvePromise({ name, output: signal ? `${output}tsc was killed by ${signal} before the end: is the memory enough?` : output, failed: code !== 0 }));
  });
}

/**
 * Type-checks the specs of every package under `packages`, with the `tsconfig.spec.json` of the package, the ones of
 * the schematics, with theirs, and the ones of the documentation site in `src/docs`, with its `tsconfig.json`. With them
 * the configurations of Vite and of Vitest, with `tsconfig.vite.json`, which the projects of the packages leave out. Vitest
 * and Vite strip the types without checking them: the tests run after this check, which exits with code `1` when
 * a project has errors.
 */
async function typecheckSpecs(): Promise<void> {
  const packagesRoot = resolve(repositoryRoot, 'packages');
  const projects = readdirSync(packagesRoot).map(name => ({ name: `@xaendar/${name}`, tsconfigPath: resolve(packagesRoot, name, 'tsconfig.spec.json') }));
  projects.push(
    { name: 'schematics', tsconfigPath: resolve(repositoryRoot, 'schematics/tsconfig.spec.json') },
    { name: 'docs', tsconfigPath: resolve(repositoryRoot, 'src/docs/tsconfig.json') },
    { name: 'configurations of Vite', tsconfigPath: resolve(repositoryRoot, 'tsconfig.vite.json') }
  );

  const missing = projects.filter(({ tsconfigPath }) => !existsSync(tsconfigPath));
  if (missing.length) {
    for (let i = 0; i < missing.length; i++) {
      console.error(`❌  ${missing[i].name}: no ${missing[i].tsconfigPath}`);
    }

    process.exit(1);
  }

  // A `tsc` takes a core and from 0.8 to 2 GB, and the projects are about thirty: as many at once as the processors, one at most for each 4 GB
  const results: TypecheckResult[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.max(1, Math.min(availableParallelism(), Math.round(totalmem() / 4 / 1024 ** 3))) }, async () => {
    while (next < projects.length) {
      const index = next++;
      const { name, tsconfigPath } = projects[index];
      results[index] = await typecheck(name, tsconfigPath);
    }
  }));

  const failures = results.filter(({ failed }) => failed);
  for (let i = 0; i < failures.length; i++) {
    const { name, output } = failures[i];
    console.error(`❌ Type errors in the specs of ${name}:\n${output}`);
  }

  if (failures.length) {
    process.exit(1);
  }

  console.log(`✅ Specs type-checked: ${results.map(({ name }) => name).join(', ')}`);
}

typecheckSpecs();
