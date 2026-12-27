#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { supportsNode } from './utils/node-version/node-version.utils';

/*
  The command of the published package. It imports the CLI only once the version of Node is checked, and nothing else before:
  an import of the CLI (Vite, Babel) fails on an older Node with an error that does not name the version needed. The
  versions are the ones npm reads, which the build writes in the package.json.
*/
const { engines } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf-8'));
if (supportsNode(engines.node, process.versions.node)) {
  await import('./index');
} else {
  console.error(`✖  xd needs Node ${engines.node}: this is Node ${process.versions.node}`);
  process.exitCode = 1;
}
