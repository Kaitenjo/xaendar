import { parentPort, Worker, workerData } from 'node:worker_threads';

/*
  Stops the suite when an attack never ends. An attack that hangs may keep the only thread of the suite busy (a parser
  caught in a loop), where no timer runs: the clock is in a thread of its own.
*/

/**
 * The longest an attack may take, far above what the slowest takes.
 */
const LIMIT = 180_000;

if (workerData?.watchdog) {
  let timer;
  parentPort.on('message', attack => {
    clearTimeout(timer);
    if (attack) {
      timer = setTimeout(() => {
        // N.B. Deliberate: written by the thread itself, since console waits for the busy one
        process.getBuiltinModule('node:fs').writeSync(2, `✖  ${attack.title}: still running after ${LIMIT / 1000} s\n`);
        for (const pid of attack.programs) {
          try {
            process.kill(pid, 'SIGKILL');
          } catch {
            // The program ended meanwhile
          }
        }

        process.kill(process.pid, 'SIGKILL');
      }, LIMIT);
    }
  });
}

/**
 * Starts the clock of the attacks.
 *
 * @returns The function to call with each attack that starts and the programs open, and with nothing once it ends.
 */
export function startWatchdog() {
  const worker = new Worker(new URL(import.meta.url), { workerData: { watchdog: true } });
  worker.unref();
  return attack => worker.postMessage(attack);
}
