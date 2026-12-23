import { loadSignals } from '@xaendar/signals';

// The modules of @xaendar/core need the global Signal as soon as they are evaluated
loadSignals();
await import('./bootstrap');
