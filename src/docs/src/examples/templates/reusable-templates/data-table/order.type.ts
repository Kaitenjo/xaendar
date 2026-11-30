/**
 * An order listed by the table of the example.
 */
export type Order = {
  /**
   * The number of the order.
   */
  readonly id: number;
  /**
   * The name of the customer.
   */
  readonly customer: string;
  /**
   * The amount of the order.
   */
  readonly total: number;
};
