import type { RowList } from '../../types/row-list.type';

/**
 * The long lists of `@@virtualRows`, by the element holding their rows: where `@@rovingFocus` finds the one an item is in.
 *
 * N.B. Deliberate, for the weight: in a module of its own, which holds no logic. The one reaching the rows is in
 * `RowsViewport`, so that a menu or a bar of tabs, far more common than a long list, does not link it.
 */
export const ROW_LISTS = new WeakMap<Element, RowList>();
