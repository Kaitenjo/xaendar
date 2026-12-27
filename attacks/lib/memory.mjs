/*
  Loaded by the server under attack before its own code: whenever the suite asks, it answers the megabytes the server
  keeps. The garbage is collected first, since what Node has not freed yet comes and goes by hundreds of megabytes.
*/
process.on('message', () => {
  globalThis.gc();
  const { external, heapUsed } = process.memoryUsage();
  process.send(Math.round((heapUsed + external) / 1024 ** 2));
});
