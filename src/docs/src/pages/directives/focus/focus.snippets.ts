import type { SourceFile } from '../../../core/sources/source-files.utils';
import focusTrapSpecCode from '../../../examples/directives/focus/focus-trap-panel/focus-trap-panel.xd.component.spec.ts?raw';
import rovingFocusSpecCode from '../../../examples/directives/focus/focus-tabs/focus-tabs.xd.component.spec.ts?raw';

/**
 * The snippet `focus-tabs.xd.component.spec.ts`, shown by the page directives/focus and by the Testing guide: the spec
 * of the tabs of the page, read from the example, whose specs run it, through `rovingFocusHarness`.
 */
export const ROVING_FOCUS_SPEC: SourceFile = { name: 'focus-tabs.xd.component.spec.ts', lang: 'ts', code: rovingFocusSpecCode };

/**
 * The snippet `focus-trap-panel.xd.component.spec.ts`, shown by the page directives/focus and by the Testing guide: the
 * spec of the panel of the page, read from the example, whose specs run it, through `focusTrapHarness`.
 */
export const FOCUS_TRAP_SPEC: SourceFile = { name: 'focus-trap-panel.xd.component.spec.ts', lang: 'ts', code: focusTrapSpecCode };
