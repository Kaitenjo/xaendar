import type { TsConfig } from './ts-config.type';

/**
 * What a request of the editor read of the disk, which its next steps take from here. A new request has another object,
 * so whoever keeps something else read of the disk tells from it when to read it again.
 */
export type DiskReads = {
  /**
   * The TypeScript projects, by the directory they were looked for from.
   */
  readonly configs: Map<string, TsConfig>;
};
