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
 * The rendering of the project adds its own types after them, and the files outside of `src` it type-checks: for a project
 * rendering its pages on the server, the types of Node and `server.ts`. No `rootDir` is set, since nothing is emitted
 * (`noEmit`) and it would reject those files; neither are `outDir`, `sourceMap` nor `declaration`, the last of which would refuse
 * the types a declaration cannot name, as the one inferred for a mixin of components.
 *
 * @param rendering - The rendering of the project, with the types it needs and the files it includes.
 * @returns The formatted JSON string.
 */
export function tsconfigJson(rendering: Pick<ProjectRendering, 'types' | 'include'>): string {
  let types = '"vite/client"';
  if (rendering.types?.length) {
    for (let i = 0; i < rendering.types.length; i++) {
      types = `${types}, ${JSON.stringify(rendering.types[i])}`;
    }
  }

  let include = '"src/**/*.ts"';
  if (rendering.include?.length) {
    for (let i = 0; i < rendering.include.length; i++) {
      include = `${include}, ${JSON.stringify(rendering.include[i])}`;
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
  "include": [${include}],
  "exclude": [
    "dist",
    "node_modules",
    "**/*.spec.ts"
  ]
}`;
}
