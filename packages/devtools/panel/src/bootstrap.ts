import { provideRoot } from '@xaendar/di';
import { connectPanel } from './core/panel-connection/panel-connection';
import { PanelStore } from './core/panel-store/panel-store';

// The store exists before the components, which read it once connected
const store = connectPanel(send => new PanelStore(send));
await provideRoot([{ token: PanelStore, value: store }]);
await import('./shell/xdt-panel/xdt-panel.xd.component');
