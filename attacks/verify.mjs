import { parseArgs } from 'node:util';
import { startApi, startServer, startSite } from './lib/network.mjs';
import { buildTarget, followPrograms, stopAll } from './lib/project.mjs';
import { startWatchdog } from './lib/watchdog.mjs';

/*
  Runs the attacks of SECURITY.md against the packages of dist/@xaendar, which `npm run build:projects` writes first: an
  application created by `xd new` and built for production, its server, the browser and the tools.

  Usage: node attacks/verify.mjs [server] [browser] [tools]   (every group when no name is given)
    --only=<text>   the attacks whose name holds the text
    --rounds=<n>    how many times to repeat the random attacks (1)
    --seed=<n>      where the random attacks start, to run a failure again or to look for new ones (1)
    --skip-build    use the application of the run before
*/

const GROUPS = {
  server: async context => (await import('./server.mjs')).serverAttacks(context),
  browser: async context => (await import('./browser.mjs')).browserAttacks(context),
  tools: async context => (await import('./tools.mjs')).toolsAttacks(context)
};

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    only: { type: 'string', default: '' },
    rounds: { type: 'string', default: '1' },
    seed: { type: 'string', default: '1' },
    'skip-build': { type: 'boolean', default: false }
  }
});
const unknown = positionals.find(name => !Object.hasOwn(GROUPS, name));
if (unknown) {
  throw new Error(`There is no group ${unknown}: give ${Object.keys(GROUPS).join(', ')}`);
}

const rounds = Number(values.rounds);
const seed = Number(values.seed);
// However the run ends, an error nobody catches included, no program is left behind
process.on('exit', stopAll);
for (const signal of ['SIGHUP', 'SIGINT', 'SIGTERM']) {
  process.on(signal, () => process.exit(1));
}

const watch = startWatchdog();
followPrograms(programs => watch({ programs }));
let held = 0;
let broken = 0;
try {
  if (!values['skip-build']) {
    await buildTarget();
  }

  const api = await startApi();
  const { port, program } = await startServer(api);
  const site = await startSite(port, api);
  for (const name of positionals.length ? positionals : Object.keys(GROUPS)) {
    console.log(`\n${name}`);
    const attacks = await GROUPS[name]({ api, port, program, site, rounds, seed });
    for (const [title, attack] of Object.entries(attacks).filter(([title]) => title.toLowerCase().includes(values.only.toLowerCase()))) {
      const started = performance.now();
      watch({ title });
      try {
        const detail = await attack();
        held++;
        console.log(`✔  ${title}: ${detail} (${((performance.now() - started) / 1000).toFixed(1)} s)`);
      } catch (error) {
        broken++;
        console.error(`✖  ${title}: ${error?.stack ?? error}`);
      }

      watch();
    }
  }
} finally {
  stopAll();
}

console.log(`\n${held} attacks held, ${broken} got through (seed ${seed}, rounds ${rounds})`);
process.exit(broken ? 1 : 0);
