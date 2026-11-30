# `@xaendar/core/testing`

Helpers for specs.


Importing it makes the `@defer` blocks rendered from then on findable by the specs.

### getDeferBlocks (function)

```ts
getDeferBlocks(host: Element): DeferBlockFixture[]
```

The `@defer` blocks the component of `host` renders in its shadow root, in render order (nested ones once rendered, destroyed ones left out).

### setDeferBlockBehavior (function)

```ts
setDeferBlockBehavior(value: 'playthrough' | 'manual'): void
```

For the blocks rendered after the call: `'playthrough'` (default) as in the browser; `'manual'` never arms their triggers, `when` or `prefetch`, the spec shows each part with `render`. Set `'playthrough'` again in `afterEach`.

### DeferBlockFixture (type)

```ts
DeferBlockFixture = { readonly state: DeferBlockState; render(state: DeferBlockState, error?: unknown): Promise<void> }
```

`state` is the part shown. `render` shows a part at once, stopping the triggers and the times: `'complete'` awaits the modules of the content, `'error'` passes the error to the `@error`; it rejects when the block declares no such part.

### DeferBlockState (type)

```ts
DeferBlockState = 'placeholder' | 'loading' | 'complete' | 'error'
```

### DeferBlockBehavior (type)

```ts
DeferBlockBehavior = 'playthrough' | 'manual'
```
