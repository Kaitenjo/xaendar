import type { Output } from '@xaendar/core';

/**
 * What a component opened by `openDialog` answers with: the detail of its `closed` event, nothing for a component without
 * one, which only the user closes.
 *
 * @template Component - The component.
 */
export type DialogValue<Component> = Component extends { closed: Output<infer Value> } ? Value : undefined;
