import type { Config } from '@stencil/core';

/*
  The Stencil page of the framework comparison. The build goes into the public folder of the documentation site,
  which shows it in an iframe, without the service worker Stencil adds by default. The build script then removes
  `build/employees.js`, the loader for browsers without modules, which the page never loads: the comparison measures
  the JavaScript of each build from its files.
*/
export const config: Config = {
  namespace: 'employees',
  globalStyle: '../shared/base.css',
  outputTargets: [
    {
      type: 'www',
      dir: '../../public/comparison/stencil',
      empty: true,
      serviceWorker: null
    }
  ]
};
