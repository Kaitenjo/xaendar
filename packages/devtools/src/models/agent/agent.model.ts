import type { CustomElement, DevtoolsHook, Effect } from '@xaendar/core/devtools';
import type { ProviderLevel } from '@xaendar/di/devtools';
import { membersOf } from '@xaendar/internals/dom';
import type { AgentHost } from '../../types/agent-host.type';
import type { AgentMessage } from '../../types/agent-message.type';
import type { InspectedNode, MemberView, OwnerView, ProviderLevelView } from '../../types/inspected-node.type';
import type { MismatchView } from '../../types/mismatch-view.type';
import type { PanelMessage, ValuePath } from '../../types/panel-message.type';
import type { CoreRuntime, DiRuntime, Runtime } from '../../types/runtime.type';
import { describeValue, type ListedNames, readPath, toJson, toKey } from '../../utils/describe-value/describe-value.util';
import { describeReaders, describeSources, MAX_ELEMENT_SOURCES, nameOwner, type SharedSources } from '../../utils/effect-views/effect-views.util';
import { SignalNames } from '../../utils/signal-names/signal-names.util';
import { type Tree, walkTree } from '../../utils/walk-tree/walk-tree.util';
import { Recorder } from '../recorder/recorder.model';

/**
 * How long after an activity of the application the panel is updated, in milliseconds.
 */
const REFRESH_DELAY = 100;

/**
 * How often the page is read again while a panel is open, in milliseconds: an element removed and a field written run no
 * effect.
 */
const POLL_DELAY = 1000;

/**
 * How many effects of an element are described: a list gives some to each of its rows.
 */
const MAX_EFFECTS = 500;

/**
 * The name shown for a signal nothing names.
 */
const UNNAMED = '(signal)';

/**
 * Reads the application for the panels and answers them.
 *
 * With no panel connected it only collects the differences the hydration finds, which happen before any opens: neither
 * the tree is walked nor the effects are listened to.
 */
export class Agent {
  /**
   * What reads the components and the signals.
   */
  private readonly _core: CoreRuntime;
  /**
   * What reads the injectors, `undefined` without `@xaendar/di`.
   */
  private readonly _di: DiRuntime | undefined;
  /**
   * The identifiers of the elements.
   */
  private readonly _ids = new WeakMap<Element, number>();
  /**
   * The names of the signals.
   */
  private readonly _names: SignalNames;
  /**
   * The owners of the effects that do not tell it: the ones of `effect()` and of `resource()`.
   */
  private readonly _owners = new WeakMap<Effect, CustomElement>();
  /**
   * The signals and the effects looked for among the whole application in vain, not looked for again.
   */
  private readonly _unknown = new WeakSet<object>();
  /**
   * Whether the whole application was read in the task going on, in which nothing of it changes.
   */
  private _indexed = false;
  /**
   * The updates.
   */
  private readonly _recorder: Recorder;
  /**
   * The places of the values whose members the panel shows.
   */
  private readonly _expanded = new Set<string>();
  /**
   * The last tree sent, `undefined` with no panel connected.
   */
  private _tree: Tree | undefined;
  /**
   * The element selected.
   */
  private _selected: Element | undefined;
  /**
   * The last messages sent, by their type, so that one that changed nothing is not sent.
   */
  private readonly _sent = new Map<AgentMessage['type'], string>();
  /**
   * The timer reading the page again.
   */
  private _poll: ReturnType<typeof setInterval> | undefined;
  /**
   * The timer updating the panel after an activity.
   */
  private _refreshing: ReturnType<typeof setTimeout> | undefined;

  /**
   * @param runtime - The runtime of the application.
   * @param _host - The page.
   * @param _hook - What the devtools listen to, which the runtime reads.
   * @param _mismatches - The differences the hydration found, filled as it finds them.
   */
  constructor([core, di]: Runtime, private readonly _host: AgentHost, private readonly _hook: DevtoolsHook, private readonly _mismatches: readonly MismatchView[]) {
    this._core = core;
    this._di = di;
    this._names = new SignalNames(core);
    this._recorder = new Recorder(core, node => this._nameSignal(node), (update, profile) => this._host.post({ type: 'update', update, profile }));
  }

  /**
   * Names the signals a module declares, as the dev server lists them.
   *
   * @param module - The path of the module.
   * @param variables - Its variables.
   */
  public nameModule(module: string, variables: Readonly<Record<string, unknown>>): void {
    this._names.add(module, Object.entries(variables));
  }

  /**
   * Answers a message of a panel.
   *
   * @param message - The message.
   */
  public receive(message: PanelMessage): void {
    switch (message.type) {
      case 'connect':
        this._connect();
        break;

      case 'disconnect':
        this._disconnect();
        break;

      case 'select':
        this.select(this._tree?.elements.get(message.id));
        break;

      case 'highlight':
        this._host.highlight(message.id === undefined ? undefined : this._tree?.elements.get(message.id));
        break;

      case 'pick':
        this._host.pick(message.active);
        this._host.post({ type: 'picking', active: message.active });
        break;

      case 'expand':
        this._expanded[message.open ? 'add' : 'delete'](toKey(message.path));
        this._refresh();
        break;

      case 'write':
        this._write(message.path, message.json);
        break;

      case 'log':
        this._log(message.path);
        break;

      case 'record':
        this._recorder[message.active ? 'start' : 'stop']();
        this._host.post({ type: 'recording', active: message.active });
        break;
    }
  }

  /**
   * Selects an element: the nearest one the tree shows, from the element up.
   *
   * @param element - The element.
   */
  public select(element: Element | undefined): void {
    this._refreshTree();
    let current: Node | null | undefined = element;
    while (current && !(current instanceof Element && this._tree?.elements.has(this._ids.get(current)!))) {
      current = current instanceof ShadowRoot ? current.host : membersOf(current).parentNode;
    }

    this._selected = current as Element | undefined;
    this._expanded.clear();
    this._refresh();
  }

  /**
   * Starts sending what the panel shows, all of it again when another one connects.
   */
  private _connect(): void {
    this._sent.clear();
    this._poll ??= setInterval(() => this._refresh(), POLL_DELAY);
    this._refresh();
    this._post({ type: 'mismatches', mismatches: this._mismatches });
    this._host.post({ type: 'recording', active: this._recorder.active });
    this._listen();
  }

  /**
   * Stops reading the page.
   */
  private _disconnect(): void {
    clearInterval(this._poll);
    clearTimeout(this._refreshing);
    this._poll = this._refreshing = this._tree = this._selected = undefined;
    this._expanded.clear();
    // Kept, they could weigh as much as the values of the application they describe
    this._sent.clear();
    this._recorder.stop();
    this._host.highlight(undefined);
    this._host.pick(false);
    this._listen();
  }

  /**
   * Listens to the runtime: to the effects and the connections only with a panel connected.
   */
  private _listen(): void {
    Object.assign(this._hook, this._poll
      ? {
        effect: (effect, run) => {
          this._scheduleRefresh();
          this._recorder.active ? this._recorder.time('effect', () => ({ owner: this._nameOwnerOf(effect), label: this._core.describeEffect(effect).label }), run) : run();
        },
        connection: (component, run) => {
          this._scheduleRefresh();
          this._recorder.active ? this._recorder.time('render', () => ({ owner: nameOwner(component), label: '' }), run, () => this._core.getLifecycleState(component) === 'rendered') : run();
        }
      } satisfies DevtoolsHook
      : { effect: undefined, connection: undefined });
  }

  /**
   * Updates the panel soon, once for any number of activities.
   */
  private _scheduleRefresh(): void {
    this._refreshing ??= setTimeout(() => this._refresh(), REFRESH_DELAY);
  }

  /**
   * Sends what changed since the last time.
   */
  private _refresh(): void {
    clearTimeout(this._refreshing);
    this._refreshing = undefined;
    this._refreshTree();
    if (!membersOf(this._selected)?.isConnected) {
      this._selected = undefined;
    }

    this._post({ type: 'inspected', node: this._selected && this._inspect(this._selected) });
    this._post({ type: 'mismatches', mismatches: this._mismatches });
  }

  /**
   * Reads the tree again and sends it when it changed.
   */
  private _refreshTree(): void {
    this._tree = walkTree(this._core, document.documentElement, this._ids, this._host.element);
    this._post({ type: 'tree', nodes: this._tree.nodes, more: this._tree.more });
  }

  /**
   * Sends a message, unless the last one of its type was the same.
   *
   * @param message - The message.
   */
  private _post(message: AgentMessage): void {
    const json = JSON.stringify(message);
    if (this._sent.get(message.type) !== json) {
      this._sent.set(message.type, json);
      this._host.post(message);
    }
  }

  /**
   * Describes the element selected.
   *
   * @param element - The element.
   * @returns The description.
   */
  private _inspect(element: Element): InspectedNode {
    const nameSignal = (node: object): string => this._nameSignal(node);
    const shared: SharedSources = { followed: new Set(), left: MAX_ELEMENT_SOURCES, names: new Map() };
    const effects = this._core.isComponent(element) ? this._core.getEffects(element) : [];
    return {
      id: this._ids.get(element)!,
      name: membersOf(element).localName,
      owners: this._ownersOf(element).map((owner, index) => this._describeOwner(owner, index, shared.names)),
      effects: effects.slice(0, MAX_EFFECTS).map(effect => {
        const { kind, label } = this._core.describeEffect(effect);
        return { kind, label, sources: describeSources(this._core, effect as unknown as Signal.Computed<unknown>, nameSignal, shared) };
      }),
      moreEffects: Math.max(0, effects.length - MAX_EFFECTS),
      ...(this._di && { providers: this._di.inspectProviders(element).map((level, index) => this._describeLevel(level, index, shared.names)) })
    };
  }

  /**
   * Gives what has members on an element: the component, then its directives.
   *
   * @param element - The element.
   * @returns The component and the directives.
   */
  private _ownersOf(element: Element): Parameters<CoreRuntime['inspectMembers']>[0][] {
    const directives = this._core.getAppliedDirectives(element);
    return this._core.isComponent(element) ? [element, ...directives] : directives;
  }

  /**
   * Describes a component or a directive.
   *
   * @param owner - The component or the directive.
   * @param index - Its index among the ones of the element.
   * @param names - The names listed in the same reading.
   * @returns The description.
   */
  private _describeOwner(owner: Parameters<CoreRuntime['inspectMembers']>[0], index: number, names: ListedNames): OwnerView {
    return {
      name: owner.constructor.name,
      kind: owner instanceof Element ? 'component' : 'directive',
      members: this._core.inspectMembers(owner).map(({ value, ...member }): MemberView => {
        if (member.kind === 'event') {
          return { ...member, readers: [] };
        }

        return {
          ...member,
          value: describeValue(this._core, value, [String(index), member.name], this._expanded, names),
          json: this._core.isWritableSignal(value) ? toJson(() => this._core.readSignal(value), names) : undefined,
          readers: describeReaders(this._core, value, node => this._nameSignal(node), effect => this._nameOwnerOf(effect as unknown as Effect))
        };
      })
    };
  }

  /**
   * Describes the providers of a level.
   *
   * @param level - The level.
   * @param index - Its index.
   * @param names - The names listed in the same reading.
   * @returns The description.
   */
  private _describeLevel({ kind, node, providers }: ProviderLevel, index: number, names: ListedNames): ProviderLevelView {
    return {
      name: kind === 'root' ? 'root' : kind === 'injector' ? `injector of ${nameOwner(node)}` : nameOwner(node),
      providers: providers.map(({ value, ...provider }, position) => ({
        ...provider,
        ...(provider.created && { value: describeValue(this._core, value, ['providers', String(index), String(position)], this._expanded, names) })
      }))
    };
  }

  /**
   * Finds the value at a place of the element selected.
   *
   * @param path - The place.
   * @returns The value as it is, a signal included.
   */
  private _resolve([first, second, ...rest]: ValuePath): readonly [value: unknown, rest: ValuePath] {
    if (first === 'providers') {
      return [this._di!.inspectProviders(this._selected!)[Number(second)]?.providers[Number(rest[0])]?.value, rest.slice(1)];
    }

    const owner = this._ownersOf(this._selected!)[Number(first)];
    return [owner && this._core.inspectMembers(owner).find(({ name }) => name === second)?.value, rest];
  }

  /**
   * Writes a signal of the element selected.
   *
   * @param path - Its place.
   * @param json - The value, `undefined` for `undefined`.
   */
  private _write(path: ValuePath, json: string | undefined): void {
    if (!this._selected) {
      return;
    }

    const [value] = this._resolve(path);
    if (this._core.isWritableSignal(value)) {
      this._core.writeSignal(value, json === undefined ? undefined : JSON.parse(json));
      this._scheduleRefresh();
    }
  }

  /**
   * Logs a value of the element selected, kept as `$xd` for the console.
   *
   * @param path - Its place, empty for the element.
   */
  private _log(path: ValuePath): void {
    if (this._selected) {
      const [value, rest] = path.length ? this._resolve(path) : [this._selected, path];
      const read = readPath(this._core, value, rest);
      (globalThis as Record<string, unknown>)['$xd'] = read;
      console.log('$xd =', read);
    }
  }

  /**
   * Gives the name of a signal, looking for it among the whole application the first time.
   *
   * @param node - Its node.
   * @returns The name.
   */
  private _nameSignal(node: object): string {
    return this._names.get(node) ?? (this._indexFor(node) ? this._names.get(node) : undefined) ?? UNNAMED;
  }

  /**
   * Gives the name of the component an effect belongs to.
   *
   * @param effect - The effect.
   * @returns The name, empty when nothing tells.
   */
  private _nameOwnerOf(effect: Effect): string {
    const owner = this._core.describeEffect(effect).owner ?? this._owners.get(effect) ?? (this._indexFor(effect) ? this._owners.get(effect) : undefined);
    return owner ? nameOwner(owner) : '';
  }

  /**
   * Names the signals and the effects of the whole application, unless it was done for this one already, or in this task
   * for another one: a list may have a signal nothing names in each of its rows.
   *
   * @param target - The signal or the effect looked for.
   * @returns Whether it was done.
   */
  private _indexFor(target: object): boolean {
    if (this._unknown.has(target)) {
      return false;
    }

    this._unknown.add(target);
    if (this._indexed) {
      return false;
    }

    this._indexed = true;
    queueMicrotask(() => { this._indexed = false; });
    // Every element gives the providers of the ones above it again
    const provided = new Set<unknown>();
    for (const element of walkTree(this._core, document.documentElement, this._ids, this._host.element).elements.values()) {
      for (const owner of this._ownersOf(element)) {
        this._names.add(owner.constructor.name, this._core.inspectMembers(owner).map(({ name, value }) => [name, value] as const));
      }

      if (this._core.isComponent(element)) {
        this._core.getEffects(element).forEach(effect => this._owners.set(effect, element));
      }

      this._di?.inspectProviders(element).forEach(({ providers }) => providers.forEach(({ value }) => {
        if (!provided.has(value)) {
          provided.add(value);
          this._names.addFieldsOf(value);
        }
      }));
    }

    return true;
  }
}
