import { readFile } from 'node:fs/promises';
import { wait } from './assert.mjs';
import { start } from './project.mjs';

/**
 * Runs something that may refuse its input.
 *
 * @param action - What to run, in this process.
 * @returns What it took of the processor, in milliseconds, which the other programs of the machine do not change, its
 *   result and its error.
 */
export async function measure(action) {
  const started = process.cpuUsage();
  let error = '';
  let result;
  try {
    result = await action();
  } catch (reason) {
    error = String(reason?.message ?? reason);
  }

  const { user, system } = process.cpuUsage(started);
  return { ms: Math.round((user + system) / 1000), error, result };
}

/**
 * Reads the memory a program takes, which Linux alone tells of another program.
 *
 * @param pid - The id of its process.
 * @returns The megabytes, 0 where the system does not tell them.
 */
export async function readMemory(pid) {
  const status = await readFile(`/proc/${pid}/status`, 'utf-8').catch(() => '');
  return Number(/VmRSS:\s*(\d+)/.exec(status)?.[1] ?? 0) / 1024;
}

/**
 * Runs a program that may never end or fill the memory of the machine, stopped as soon as it takes more than it may.
 * For Linux, which tells the memory of another program.
 *
 * @param args - The arguments of Node.
 * @param limits - The megabytes and the milliseconds it may take.
 * @returns What it wrote, and why it was stopped, if it was.
 */
export async function runBounded(args, { megabytes, ms }) {
  const program = await start(args, {});
  const started = performance.now();
  let closed = false;
  program.child.on('close', () => closed = true);
  try {
    while (!closed) {
      if (await readMemory(program.child.pid) > megabytes) {
        return { output: program.output, stopped: `more than ${megabytes} MB` };
      }

      if (performance.now() - started > ms) {
        return { output: program.output, stopped: `still running after ${ms / 1000} s` };
      }

      await wait(20);
    }

    return { output: program.output, stopped: '' };
  } finally {
    program.stop();
  }
}
