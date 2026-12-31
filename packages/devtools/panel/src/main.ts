import { loadSignals } from '@xaendar/signals';

// The component of the panel, in the page already, creates its signals as soon as its class is defined
loadSignals();
await import('./bootstrap');
