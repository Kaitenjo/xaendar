import type { Span } from '../../types/span.type';

/** 
 * Maps a column range in the generated shim back to its originating span in the template source. 
 */
export type LineMapping = {
  /** 
   * Inclusive start column in the generated line. 
   */
  columnStart: number;
  /** 
   * Exclusive end column in the generated line. 
   */
  columnEnd: number;
  /** 
   * Corresponding span in the original template source. 
   */
  original: Span;
  /**
   * Whether what is mapped goes on in the next line of the shim, where another mapping holds the rest of it.
   */
  continues?: boolean;
}
