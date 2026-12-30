import type { ProjectRendering } from '../../types/project-rendering.type';

/**
 * Generates the content of the project `tsconfig.json`.
 *
 * Targets ES2026, uses `moduleResolution: bundler` for Vite compatibility,
 * and enables the strictest type-checking options available in TypeScript 6.
 * Several options that were non-default in earlier versions are now the
 * TypeScript 6 default and are therefore omitted.
 *
 * The `types` give the modules what Vite adds to them: `import.meta.env`, and the imports of stylesheets, images and other
 * assets. The libraries of a workspace get them too, since their `tsconfig.json` extends this one.
 *
 * It holds the options alone, no file: the ones of the application, which the build type-checks, are in `tsconfig.app.json`,
 * the specs and the configuration of Vite in `tsconfig.spec.json`. Both extend it, as the libraries do, and it refers to them,
 * so that the editor and ESLint find the project of each file, as in the projects Vite creates. In one project the types of
 * Vitest and of Node, which only those files need, would reach the components too.
 *
 * The rendering of the project adds its own types after them: the ones of Node for a project rendering its pages on the
 * server. No `rootDir` is set, since nothing is emitted (`noEmit`) and it would reject the files outside of `src`; neither are
 * `outDir`, `sourceMap` nor `declaration`, the last of which would refuse the types a declaration cannot name, as the one
 * inferred for a mixin of components.
 *
 * @param rendering - The rendering of the project, with the types it needs.
 * @returns The formatted JSON string.
 */
export function tsconfigJson(rendering: Pick<ProjectRendering, 'types'>): string {
  let types = '"vite/client"';
  if (rendering.types?.length) {
    for (let i = 0; i < rendering.types.length; i++) {
      types = `${types}, ${JSON.stringify(rendering.types[i])}`;
    }
  }

  return `{
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "lib": [
      "ESNext",
      "DOM"
    ],
    "isolatedModules": true,
    "moduleDetection": "force",
    "noUncheckedIndexedAccess": true,
    "noEmit": true,
    "skipLibCheck": true,
    "paths": {
      "@/*": ["./src/*"]
    },
    "types": [${types}]
  },
  "files": [],
  "references": [
    { "path": "./tsconfig.app.json" },
    { "path": "./tsconfig.spec.json" }
  ]
}`;
}
