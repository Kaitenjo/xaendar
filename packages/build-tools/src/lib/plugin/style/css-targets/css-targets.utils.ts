import type { Targets } from 'lightningcss';
import type { ResolvedConfig } from 'vite';

/**
 * The browsers Lightning CSS knows, by the names the targets of Vite give them. The others (`node`, `hermes`…) run no CSS.
 */
const BROWSERS: Readonly<Record<string, keyof Targets>> = {
  chrome: 'chrome',
  edge: 'edge',
  firefox: 'firefox',
  ie: 'ie',
  ios: 'ios_saf',
  opera: 'opera',
  safari: 'safari'
};

/**
 * The first browsers running each edition of ECMAScript, as Vite reads a target such as `es2022` for the CSS of the pages.
 */
const EDITIONS: Readonly<Record<string, string>> = {
  2015: 'chrome49 edge13 safari10 ios10 firefox44 opera36',
  2016: 'chrome50 edge13 safari10 ios10 firefox43 opera37',
  2017: 'chrome58 edge15 safari11 ios11 firefox52 opera45',
  2018: 'chrome63 edge79 safari12 ios12 firefox58 opera50',
  2019: 'chrome73 edge79 safari12.1 ios12.1 firefox64 opera60',
  2020: 'chrome80 edge80 safari14.1 ios14.5 firefox80 opera67',
  2021: 'chrome85 edge85 safari14.1 ios14.5 firefox80 opera71',
  2022: 'chrome94 edge94 safari16.4 ios16.4 firefox93 opera80',
  2023: 'chrome110 edge110 safari16.4 ios16.4 firefox146 opera96',
  2024: 'chrome119 edge119 safari17.4 ios17.4 firefox145 opera105',
  2025: 'chrome136 edge136 safari26.0 ios26.0 firefox138 opera121'
};

/**
 * A browser with its version, among the targets.
 */
const BROWSER_VERSION = /^([a-z]+)(\d+)(?:\.(\d+))?/;

/**
 * Gives Lightning CSS the browsers the build is made for (`build.cssTarget` of Vite, else `build.target`), so that the
 * stylesheets of the components get the prefixes the ones of the pages do: Vite gives no function reading them.
 *
 * @param target - The targets of the resolved configuration.
 * @returns The oldest version of each browser, encoded as Lightning CSS asks, `undefined` when the targets name none
 *   (`esnext`, `false`).
 */
export function toCssTargets(target: ResolvedConfig['build']['cssTarget']): Targets | undefined {
  const names = (Array.isArray(target) ? target : [target || '']).flatMap(name => {
    const year = /^es(6|\d{4})$/.exec(name)?.[1];
    return year ? (EDITIONS[year === '6' ? 2015 : year] ?? '').split(' ') : name;
  });

  const targets: Targets = {};
  for (let i = 0; i < names.length; i++) {
    const [, name, major, minor = '0'] = BROWSER_VERSION.exec(names[i]) ?? [];
    const browser = name && BROWSERS[name];
    if (browser) {
      const version = Number(major) << 16 | Number(minor) << 8;
      targets[browser] = Math.min(targets[browser] ?? version, version);
    }
  }

  return Object.keys(targets).length ? targets : undefined;
}
