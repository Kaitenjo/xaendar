// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { SourceView } from '../../types/inspected-node.type';
import { toText } from '../describe-value/describe-value.util';
import { describeReaders, describeSources, MAX_ELEMENT_SOURCES, nameOwner, type SharedSources } from './effect-views.util';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const core = await import('@xaendar/core/devtools');
const { writableComputed } = await import('@xaendar/reactivity');
const nameSignal = () => 'signal';
const share = (left = MAX_ELEMENT_SOURCES): SharedSources => ({ followed: new Set(), left, names: new Map() });

class Tooltip { }

describe('nameOwner()', () => {
  it('gives the tag of an element and the class of anything else', () => {
    expect([nameOwner(document.body), nameOwner(new Tooltip())]).toEqual(['<body>', 'Tooltip']);
    const form = document.createElement('form');
    Object.defineProperty(form, 'localName', { configurable: true, value: document.createElement('input') });
    expect([nameOwner(form), toText(form, core)]).toEqual(['<form>', '<form>']);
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
    for (let sources: readonly SourceView[] = describeSources(core, last as Signal.Computed<number>, nameSignal, share()); sources.length; sources = sources[0].sources) {
      expect(sources).toMatchObject([{ name: 'signal', value: { text: '1' } }]);
      depth++;
    }

    expect(depth).toBe(5);
  });

  it('follows a computed signal several readers share once, and describes a part of the signals of a long list', () => {
    const rows = Array.from({ length: 150 }, (_value, index) => new Signal.State(index));
    const total = new Signal.Computed(() => rows.reduce((sum, row) => sum + row.get(), 0));
    const readers = rows.slice(0, 3).map(row => new Signal.Computed(() => row.get() / total.get()));
    readers.forEach(reader => reader.get());

    const shared = share();
    const [first, ...others] = readers.map(reader => describeSources(core, reader, nameSignal, shared)[1]);
    expect(first.sources).toHaveLength(101);
    expect(first.sources[100]).toEqual({ name: '…', value: { type: 'undefined', text: '50 more', expandable: false }, sources: [] });
    expect(others).toEqual(Array(2).fill({ name: 'signal', value: { type: 'number', text: '11175', expandable: false }, sources: [] }));
  });

  it('describes a part of the signals the effects of an element read all together', () => {
    const rows = Array.from({ length: 5 }, (_value, index) => new Signal.State(index));
    const readers = Array.from({ length: 3 }, () => new Signal.Computed(() => rows.reduce((sum, row) => sum + row.get(), 0)));
    readers.forEach(reader => reader.get());

    const shared = share(7);
    expect(readers.map(reader => describeSources(core, reader, nameSignal, shared).map(({ value }) => value.text)))
      .toEqual([['0', '1', '2', '3', '4'], ['0', '1', '3 more'], ['5 more']]);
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

  it('names a writable computed signal and what it reads, whether it was written or not', () => {
    const count = new Signal.State(1);
    const choice = writableComputed(() => count.get());
    const known = new Map<object, string>([[count, 'count'], [core.getSignalNode(choice)!, 'choice']]);
    const nameKnown = (node: object): string => known.get(node) ?? '(signal)';
    const reader = new Signal.Computed(() => choice());
    const watcher = new Signal.subtle.Watcher(() => undefined);
    watcher.watch(reader);
    for (const written of [undefined, 5]) {
      if (written) {
        choice.set(written);
      }

      reader.get();
      expect(describeSources(core, reader, nameKnown, share())).toMatchObject([{ name: 'choice', value: { text: String(written ?? 1) }, sources: [{ name: 'count', sources: [] }] }]);
      expect(describeReaders(core, count, nameKnown, () => '')).toEqual(['choice']);
    }

    watcher.unwatch(reader);
  });

  it('names a part of the readers of a signal a long list reads', () => {
    const count = new Signal.State(1);
    const readers = Array.from({ length: 150 }, () => new Signal.Computed(() => count.get()));
    const watcher = new Signal.subtle.Watcher(() => undefined);
    watcher.watch(...readers);
    readers.forEach(reader => reader.get());
    const name = vi.fn(nameSignal);

    expect(describeReaders(core, count, name, () => '')).toEqual([...Array(100).fill('signal'), '… 50 more']);
    expect(name).toHaveBeenCalledTimes(100);
    watcher.unwatch(...readers);
  });
});
