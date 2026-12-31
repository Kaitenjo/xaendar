import { spawn } from 'node:child_process';
import { chmod, cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stopProgram } from './watchdog.mjs';

/**
 * The folder of the suite.
 */
export const ROOT = fileURLToPath(new URL('..', import.meta.url));

/**
 * The folder the attacks write in, removed before each run.
 */
export const WORK = join(ROOT, 'dist');

/**
 * The application attacked.
 */
export const TARGET = join(WORK, 'target');

/**
 * The packages `npm run build:projects` writes.
 */
export const PACKAGES = join(ROOT, '../dist/@xaendar');

/**
 * The command line of those packages.
 */
export const CLI = join(ROOT, 'node_modules/@xaendar/cli/dist/cli.js');

/**
 * A folder holding a `npm` that only writes what it is asked into `npm.log`.
 */
const BIN = join(WORK, 'bin');

/**
 * What the environment and a file of the project keep secret: no attack may read it.
 */
export const SECRET = 'SECRET-OF-THE-SERVER';

/**
 * The origin of the application, as its `xaendar.json` gives it to the server.
 */
export const ORIGIN = 'https://shop.example';

/**
 * The programs running, stopped at the end.
 */
const running = new Set();

/**
 * What follows them, once {@link followPrograms} gives it.
 */
let follower = () => undefined;

/**
 * Follows the programs that start and end, to stop them when this process is no longer able to.
 *
 * @param listener - Receives the ids of the processes running, at each change.
 */
export function followPrograms(listener) {
  follower = listener;
}

/**
 * Starts a program in a group of its own, but on Windows, which has none, and keeps it until it ends.
 *
 * @param command - The program.
 * @param args - Its arguments.
 * @param options - The ones of `spawn`.
 * @returns The process, and how to stop it with the programs it started.
 */
function launch(command, args, options) {
  const groups = process.platform !== 'win32';
  const child = spawn(command, args, { ...options, detached: groups });
  const program = { child, output: '', stop: () => stopProgram(child.pid) };
  running.add(program);
  child.on('exit', () => {
    running.delete(program);
    follower(listPrograms());
  });
  follower(listPrograms());
  return program;
}

/**
 * Runs a program until it ends.
 *
 * @param command - The program.
 * @param args - Its arguments, given as they are.
 * @param cwd - The folder.
 * @returns The exit code and what it wrote.
 */
export function run(command, args, cwd) {
  return new Promise(resolve => {
    const { child } = launch(command, args, { cwd, env: { ...process.env, PATH: `${BIN}${delimiter}${process.env.PATH}` } });
    let output = '';
    child.stdout.on('data', data => output += data);
    child.stderr.on('data', data => output += data);
    child.on('close', code => resolve({ code, output }));
  });
}

/**
 * Runs the `xd` command.
 *
 * @param args - Its arguments.
 * @param cwd - The folder.
 * @returns The exit code and what it wrote.
 */
export function xd(args, cwd = TARGET) {
  return run(process.execPath, [CLI, ...args], cwd);
}

/**
 * Starts a program that stays open, and waits until it writes that it listens, if it does.
 *
 * @param args - The arguments of Node.
 * @param options - Its folder, its environment, what it writes once ready and its channels, when it needs others.
 * @returns The process, with what it wrote so far.
 */
export async function start(args, { cwd = TARGET, env = {}, ready, stdio }) {
  const program = launch(process.execPath, args, { cwd, stdio, env: { ...process.env, PATH: `${BIN}${delimiter}${process.env.PATH}`, ...env } });
  const { child } = program;
  await new Promise((resolve, reject) => {
    const read = data => {
      program.output += data;
      if (ready?.test(program.output)) {
        resolve();
      }
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    if (!ready) {
      resolve();
    }

    child.on('exit', code => {
      program.exited = true;
      reject(new Error(`node ${args.join(' ')} ended with ${code}:\n${program.output}`));
    });
  });
  return program;
}

/**
 * Stops every program running.
 */
export function stopAll() {
  running.forEach(({ stop }) => stop());
}

/**
 * Lists the programs running.
 *
 * @returns The id of the process of each one.
 */
export function listPrograms() {
  return Array.from(running, ({ child }) => child.pid);
}

/**
 * Runs a command that has to succeed.
 *
 * @param result - The result of {@link run}.
 * @param what - What the command does.
 * @returns What it wrote.
 */
export async function succeed(result, what) {
  const { code, output } = await result;
  if (code !== 0) {
    throw new Error(`${what} failed:\n${output}`);
  }

  return output;
}

/**
 * Installs the browser driver from the lockfile and copies the packages built where the applications find them.
 */
async function install() {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  await succeed(run(npm, ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], ROOT), 'npm ci');
  const names = await readdir(PACKAGES).catch(() => {
    throw new Error('dist/@xaendar is missing: run npm run build:projects first');
  });
  await Promise.all(names.map(name => cp(join(PACKAGES, name), join(ROOT, 'node_modules/@xaendar', name), { recursive: true })));
}

/**
 * Creates the application as a user does, with `xd new --ssr --routing`, whose `server.ts` is left as it is, puts the
 * hostile pages in it and builds it for production.
 */
export async function buildTarget() {
  await rm(WORK, { recursive: true, force: true });
  await install();
  // The packages are the ones just built: the installation `xd new` ends with would replace them with the published ones
  await mkdir(BIN, { recursive: true });
  await writeFile(join(BIN, 'npm'), '#!/bin/sh\necho "$@" >> "$(dirname "$0")/npm.log"\necho 9.9.9\n');
  await writeFile(join(BIN, 'npm.cmd'), '@echo %* >> "%~dp0npm.log"\r\n@echo 9.9.9\r\n');
  await chmod(join(BIN, 'npm'), 0o755);
  await succeed(xd(['new', 'target', '--ssr', '--routing', '--style', 'css'], WORK), 'xd new');
  await cp(join(ROOT, 'app'), TARGET, { recursive: true });
  const config = JSON.parse(await readFile(join(TARGET, 'xaendar.json'), 'utf-8'));
  config.ssr.origin = ORIGIN;
  // A page binds values to the attributes a browser runs, which the compiler refuses: what is attacked there is what comes after it
  config.security = { rejectUnsafeBindings: false };
  await writeFile(join(TARGET, 'xaendar.json'), JSON.stringify(config, undefined, 2));
  await writeFile(join(TARGET, '.env'), `TARGET_SECRET=${SECRET}\n`);
  await writeFile(join(WORK, 'outside.html'), `<p>${SECRET}</p>\n`);
  await succeed(xd(['build']), 'xd build');
}
