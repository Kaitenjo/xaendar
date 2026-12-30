#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import module from 'node:module';
import { supportsNode } from './utils/node-version/node-version.utils';

/*
  The command of the published package. It imports the CLI only once the version of Node is checked, and nothing else before:
  an import of the CLI (Vite, Babel) fails on an older Node with an error that does not name the version needed. The
  versions are the ones npm reads, which the build writes in the package.json.

  The cache of the compiled code of Node, which it keeps in the temporary folder of the user, is turned on before that
  import, so that Vite, Babel and TypeScript are not compiled at each command, as the commands of Vite and TypeScript do.
  Node writes it when it exits: a command that lasts (`start`, `preview`, `test --watch`) is interrupted, so it is
  written once what the command loads is loaded.
*/
const { engines } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf-8'));
if (supportsNode(engines.node, process.versions.node)) {
  module.enableCompileCache();
  setTimeout(() => module.flushCompileCache(), 10_000).unref();
  await import('./index');
} else {
  console.error(`✖  xd needs Node ${engines.node}: this is Node ${process.versions.node}`);
  process.exitCode = 1;
}
