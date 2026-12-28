// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { SourceView } from '../../types/inspected-node.type';
import { describeReaders, describeSources, nameOwner } from './effect-views.util';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const core = await import('@xaendar/core/devtools');
const nameSignal = () => 'signal';

class Tooltip { }

describe('nameOwner()', () => {
  it('gives the tag of an element and the class of anything else', () => {
    expect([nameOwner(document.body), nameOwner(new Tooltip())]).toEqual(['<body>', 'Tooltip']);
  });
});

describe('describeSources()', () => {
  it('follows the computed signals reading one another, up to a limit', () => {
    const count = new Signal.State(1);
    let last: Signal.State<number> | Signal.Computed<number> = count;
    for (let i = 0; i < 8; i++) {
      const read: { get(): number } = last;
      last = new Signal.Computed((): number => read.get());
    }

    (last as Signal.Computed<number>).get();
    let depth = 0;
    for (let sources: readonly SourceView[] = describeSources(core, last as Signal.Computed<number>, nameSignal); sources.length; sources = sources[0].sources) {
      expect(sources).toMatchObject([{ name: 'signal', value: { text: '1' } }]);
      depth++;
    }

    expect(depth).toBe(5);
  });
});

describe('describeReaders()', () => {
  it('leaves out the watchers, and gives none for a value that is no signal', () => {
    const count = new Signal.State(1);
    const watcher = new Signal.subtle.Watcher(() => undefined);
    watcher.watch(count);
    expect(describeReaders(core, count, nameSignal, () => '')).toEqual([]);
    expect(describeReaders(core, 1, nameSignal, () => '')).toEqual([]);
    watcher.unwatch(count);
  });
});
