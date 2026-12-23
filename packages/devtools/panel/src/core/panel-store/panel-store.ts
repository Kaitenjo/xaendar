import { signal, type Signal } from '@xaendar/core/signals';
import type { AgentMessage } from '../../../../src/types/agent-message.type';
import type { InspectedNode } from '../../../../src/types/inspected-node.type';
import type { MismatchView } from '../../../../src/types/mismatch-view.type';
import type { PanelMessage } from '../../../../src/types/panel-message.type';
import type { TreeNode } from '../../../../src/types/tree-node.type';
import type { ProfileView, UpdateView } from '../../../../src/types/update-view.type';

/**
 * How many updates are kept.
 */
const MAX_UPDATES = 300;

/**
 * A view of the panel.
 */
export type PanelTab = 'components' | 'updates' | 'hydration';

/**
 * What the panel knows of the application, as the agent of the page tells it.
 */
export class PanelStore {
  /**
   * The view shown.
   */
  public readonly tab = signal<PanelTab>('components');
  /**
   * Whether the agent answered.
   */
  public readonly connected: Signal<boolean>;
  /**
   * The elements of the tree.
   */
  public readonly tree: Signal<readonly TreeNode[]>;
  /**
   * How many elements are left out of the tree.
   */
  public readonly more: Signal<number>;
  /**
   * The element selected.
   */
  public readonly node: Signal<InspectedNode | undefined>;
  /**
   * Whether the user is choosing an element in the page.
   */
  public readonly picking: Signal<boolean>;
  /**
   * Whether the updates are recorded.
   */
  public readonly recording: Signal<boolean>;
  /**
   * The updates recorded, the last one first.
   */
  public readonly updates: Signal<readonly UpdateView[]>;
  /**
   * What each component cost while recording.
   */
  public readonly profile: Signal<readonly ProfileView[]>;
  /**
   * The differences the hydration found.
   */
  public readonly mismatches: Signal<readonly MismatchView[]>;
  private readonly _connected = signal(false);
  private readonly _tree = signal<readonly TreeNode[]>([]);
  private readonly _more = signal(0);
  private readonly _node = signal<InspectedNode | undefined>(undefined);
  private readonly _picking = signal(false);
  private readonly _recording = signal(false);
  private readonly _updates = signal<readonly UpdateView[]>([]);
  private readonly _profile = signal<readonly ProfileView[]>([]);
  private readonly _mismatches = signal<readonly MismatchView[]>([]);

  /**
   * @param send - Sends a message to the agent.
   */
  constructor(public readonly send: (message: PanelMessage) => void) {
    this.connected = this._connected;
    this.tree = this._tree;
    this.more = this._more;
    this.node = this._node;
    this.picking = this._picking;
    this.recording = this._recording;
    this.updates = this._updates;
    this.profile = this._profile;
    this.mismatches = this._mismatches;
  }

  /**
   * Reads a message of the agent.
   *
   * @param message - The message.
   */
  public receive(message: AgentMessage): void {
    switch (message.type) {
      case 'ready':
        // Another page: nothing of the previous one is true any longer
        this._node.set(undefined);
        this._picking.set(false);
        this.clear();
        this.send({ type: 'connect' });
        break;

      case 'tree':
        this._connected.set(true);
        this._tree.set(message.nodes);
        this._more.set(message.more);
        break;

      case 'inspected':
        this._node.set(message.node);
        break;

      case 'picking':
        this._picking.set(message.active);
        // The element chosen is shown where its members are
        if (!message.active) {
          this.tab.set('components');
        }
        break;

      case 'recording':
        this._recording.set(message.active);
        break;

      case 'update':
        this._updates.update(updates => [message.update, ...updates.slice(0, MAX_UPDATES - 1)]);
        this._profile.set(message.profile);
        break;

      case 'mismatches':
        this._mismatches.set(message.mismatches);
        break;
    }
  }

  /**
   * Forgets the page: the tab the browser extension inspects left it.
   */
  public leave(): void {
    this._connected.set(false);
    this._recording.set(false);
  }

  /**
   * Starts or stops recording. A recording starts empty.
   */
  public toggleRecording(): void {
    const active = !this._recording();
    if (active) {
      this.clear();
    }

    this.send({ type: 'record', active });
  }

  /**
   * Forgets the updates recorded.
   */
  public clear(): void {
    this._updates.set([]);
    this._profile.set([]);
  }

  /**
   * Shows an element of the tree among the components.
   *
   * @param id - Its identifier.
   */
  public show(id: number): void {
    this.send({ type: 'select', id });
    this.tab.set('components');
  }
}
