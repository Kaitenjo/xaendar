/**
 * Runs tasks waiting for one another, each as soon as the ones it waits for succeeded and fewer than `limit` are running.
 * One that fails keeps the tasks waiting for it, however far, from starting; the others go on.
 *
 * @param dependencies - The name of each task with the ones it waits for. Among the tasks that can start, the first of the map does.
 * @param limit - How many tasks run at the same time.
 * @param run - Runs a task: resolves to whether it succeeded.
 * @returns The tasks never started, each with the ones it was still waiting for: failed, never started, or no task at all.
 */
export async function runInOrder(dependencies: ReadonlyMap<string, readonly string[]>, limit: number, run: (name: string) => Promise<boolean>): Promise<Map<string, string[]>> {
  const waiting = new Map(Array.from(dependencies, ([name, names]) => [name, [...names]]));
  const running = new Set<Promise<void>>();

  for (;;) {
    for (const [name, names] of waiting) {
      if (running.size < limit && names.length === 0) {
        waiting.delete(name);
        const task = run(name).then(succeeded => {
          running.delete(task);
          if (succeeded) {
            waiting.forEach((others, other) => waiting.set(other, others.filter(dependency => dependency !== name)));
          }
        });
        running.add(task);
      }
    }

    if (running.size === 0) {
      return waiting;
    }

    await Promise.race(running);
  }
}
