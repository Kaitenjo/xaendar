/*
  Loaded by the server under attack before its own code. It ends the server with the suite, even one killed at once, and
  answers, whenever the suite asks, the milliseconds of processor the server has used or the megabytes it keeps. For these
  the garbage is collected first, since what Node has not freed yet comes and goes by hundreds of megabytes.
*/
process.on('disconnect', () => process.exit());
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
