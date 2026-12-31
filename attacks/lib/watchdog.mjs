import { parentPort, Worker, workerData } from 'node:worker_threads';

/*
  Stops the suite when an attack never ends. An attack that hangs may keep the only thread of the suite busy (a parser
  caught in a loop), where no timer runs: the clock is in a thread of its own.
*/

/**
 * The longest an attack may take, far above what the slowest takes.
 */
const LIMIT = 300_000;

if (workerData?.watchdog) {
  let timer;
  let programs = [];
  parentPort.on('message', message => {
    if (message?.programs) {
      programs = message.programs;
      return;
    }

    clearTimeout(timer);
    if (message) {
      timer = setTimeout(() => {
        // N.B. Deliberate: written by the thread itself, since console waits for the busy one
        process.getBuiltinModule('node:fs').writeSync(2, `✖  ${message.title}: still running after ${LIMIT / 1000} s\n`);
        programs.forEach(stopProgram);
        process.kill(process.pid, 'SIGKILL');
      }, LIMIT);
    }
  });
}

/**
 * Stops a program and the ones it started, which are in its group.
 *
 * @param pid - The id of its process.
 */
export function stopProgram(pid) {
  try {
    // A group is named by the opposite of the id of its first process; Windows has none
    process.kill(process.platform === 'win32' ? pid : -pid, 'SIGKILL');
  } catch {
    // The program ended meanwhile
  }
}

/**
 * Starts the clock of the attacks.
 *
 * @returns The function to call with each attack that starts, with the programs running at each change (`programs`), and
 *   with nothing once an attack ends.
 */
export function startWatchdog() {
  const worker = new Worker(new URL(import.meta.url), { workerData: { watchdog: true } });
  worker.unref();
  return message => worker.postMessage(message);
}
