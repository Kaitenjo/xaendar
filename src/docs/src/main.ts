import { loadSignals } from '@xaendar/signals';

/*
  Installs the global Signal polyfill, then loads the application on demand: the modules creating a
  signal as they are evaluated, and the root component of the page, created as soon as its class is defined, need it,
  and a static import would be evaluated before the polyfill is installed.
*/
loadSignals();
await import('./bootstrap');
