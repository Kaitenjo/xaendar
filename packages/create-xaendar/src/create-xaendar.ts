#!/usr/bin/env node
/*
  The program `npm create xaendar my-app` runs: `xd new my-app`, with the options written after it. The CLI reads the
  arguments of the process as it is imported, so `new` is written before the others first.
*/
process.argv.splice(2, 0, 'new');
await import('@xaendar/cli/xd');
