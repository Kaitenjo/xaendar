import type { DiskReads } from '../../types/disk-reads.type';

/**
 * What the request being answered read of the disk, `undefined` until it reads something.
 */
let diskReads: DiskReads | undefined;

/**
 * Returns what the request being answered read of the disk, for its next steps not to read it again: a request is made
 * of the work done until the event loop goes on to the next event, or until {@link startDiskReads} starts another.
 *
 * N.B. Deliberate: nothing outlives a request, as the editor is told of the changes of some files only. The next one
 * reads the disk again.
 *
 * @returns What was read, nothing yet for a new request.
 */
export function getDiskReads(): DiskReads {
  if (!diskReads) {
    diskReads = { configs: new Map() };
    setImmediate(startDiskReads);
  }

  return diskReads;
}

/**
 * Starts a request, which reads the disk again: for a function answering the editor, called maybe right after another,
 * and for a file known to have changed.
 */
export function startDiskReads(): void {
  diskReads = undefined;
}
