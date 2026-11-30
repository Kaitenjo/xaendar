/**
 * Where the update of an element structural directives are applied to stands (see `StructuralElement.state`):
 * - `binding`: its structural directives are being applied, and its first outcome is not applied yet;
 * - `idle`: no update is queued;
 * - `queued`: an update is queued among the effects (see `queueUpdate`);
 * - `disposed`: the scope holding the element was cleared, and an update still queued applies nothing.
 */
export type StructuralUpdateState = 'binding' | 'idle' | 'queued' | 'disposed';
