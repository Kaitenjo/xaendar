/*
  Loaded by the server under attack before its own code: whenever the suite asks, it answers the milliseconds of
  processor the server has used, or the megabytes it keeps. For these the garbage is collected first, since what Node has not freed yet comes and goes by hundreds of megabytes.
*/
process.on('message', asked => {
  if (asked === 'processor') {
    const { user, system } = process.cpuUsage();
    process.send((user + system) / 1000);
    return;
  }

  globalThis.gc();
  const { external, heapUsed } = process.memoryUsage();
  process.send(Math.round((heapUsed + external) / 1024 ** 2));
});
