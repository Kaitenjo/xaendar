import { PackageJson } from 'type-fest';

/**
 * Supported build targets for Xaendar packages.
 */
export type XaendarTarget = 'browser' | 'node' | 'extension';

/**
 * Extension of `PackageJson` with Xaendar-specific build settings.
 */
export type XaendarPackageJson = PackageJson & {
  /**
   * Custom field used to configure the build process for each package.
   */
  xaendar?: {
    /**
     * The intended runtime environment for the package, which determines
     * the build tool and output format. Defaults to `browser`.
     */
    target: XaendarTarget;
    /**
     * Entry point relative to the package root.
     * Defaults to `src/public-api.ts`.
     */
    entry?: string;
    /**
     * Whether to emit `.d.ts` declaration files.
     * Defaults to `true`.
     */
    dts?: boolean;
    /**
     * Whether to build this package.
     * Set to `false` for internal packages that are bundled inline
     * by their consumer (for example, compiler bundled into CLI).
     */
    build?: boolean;
    /**
     * The command the `README.md` of the published package gives to install it (`npm install --save-dev …`, `xd add …`):
     * `npm install <name>` by default, `false` for a package only the others install. It names too the packages the code using
     * this one imports: pnpm gives a project only the ones it declares.
     */
    install?: string | false;
    /**
     * The lines of the example in TypeScript the `README.md` of the published package shows under the command, for a
     * package that needs more than an import to start with: none by default.
     */
    usage?: string[];
    /**
     * The module the command of the package runs (`xd`), relative to the package root: built beside the entry, which it
     * imports once it has checked the version of Node, and named by the `bin` of the published package, not its `exports`.
     */
    executable?: string;
    /**
     * Whether to generate source maps for the output files.
     * Defaults to `true`.
     */
    sourceMap?: boolean;
    /**
     * Whether the package is a Xaendar library of components and directives: it is built by the CLI (`xd build --libs`
     * in a workspace declaring it), which transpiles its decorators and writes its `xaendar-manifest.json`, so that the
     * templates of the applications import it. `target` is not read then.
     */
    library?: boolean;
    /**
     * The folder of the application a browser package ships built, beside its code (`panel`, the panel of the devtools),
     * relative to the package root: the CLI builds it once the package is, into the folder of the same name of the
     * published package, the `outDir` its `vite.config.ts` gives.
     */
    panel?: string;
    /**
     * The secondary entries of a library or of a package for Node, by the path of the `exports` of its package they take,
     * mapped to their module relative to the package root (`{ "./testing": "src/testing/index.ts" }`): forwarded to the
     * `entries` of its library in `xaendar.json` with `library`, built beside the main entry with `target: 'node'`. A
     * browser package gives them in its `vite.config.ts` instead.
     */
    entries?: Record<string, string>;
    /**
     * The module of the compiler extension the package provides, as a path of the published package
     * (`./dist/compiler.js`): the build copies it to the `package.json` it writes, where the compiler reads it.
     */
    compilerExtension?: string;
    /**
     * The exports of the package that make a class member a signal for the templates (`{ "functions": ["httpResource"] }`),
     * and the types that do: the build copies them to the `package.json` it writes, where the compiler reads them.
     */
    signals?: { functions?: string[], types?: string[] };
  };
};
