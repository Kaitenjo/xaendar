---
paths:
  - "packages/storybook/**"
---

# @xaendar/storybook

The framework package of Storybook 11 (`@storybook/builder-vite`) for the components of a project. Nothing depends on it, and nothing of it reaches an application or a library. `xd add storybook` (in `cli`) writes the configuration. It adds no playground of code: that would need the compiler in the browser.

- **Entries**: `.` types only; `preset` (Node, what `framework: '@xaendar/storybook'` loads); `renderer` (Node, the files of the preview, from `import.meta.dirname`, never `import.meta.resolve` of the package itself, which fails in the specs); `signals`, `preview` and `docs` (browser). `signals` calls `loadSignals()` and is listed first: Storybook evaluates the files of the preview in order, before the stories.
- **Compiled as the application**: the plugins come from `@xaendar/cli/project` (`createProjectPlugins`), an entry with the public functions this package needs: the ones of `xd start`, without `pwa`, the devtools, the cache and the server compiler. Do not import `build-tools` here.
- **Public folder and `.env` files**: Storybook replaces the `root` of the project (`src`) with its folder, so what the project writes relative to it, `publicDir` and `envDir`, is resolved by the preset (`readViteConfig`), which gives the first to `staticDirs` too.
- **Descriptions** (`virtual:xaendar-component-descriptions`): `createProjectDescriber()` reads inputs, events, slots, parts and CSS custom properties from the sources, by selector, with the code writing `custom-elements.json` (`component-descriptions` in `build-tools`), so that the two never differ. `arg-types.utils.ts` turns them into `argTypes`.
- **Args**: by the name a template binds (aliases), types included (`StoryArgs`, from `_BindableProperties` and `_BindableEvents` of core). A change of args calls `update` on the component on the canvas, never creates it again, unless the story, its component or the set of names changed.
- **A component is created out of the document**, then put in the canvas by Storybook within its decorators: it renders once connected, so what a decorator gives with `provideOn` is found. `destroy` of its ref leaves what was moved in the document: remove the element first.
- **Actions**: logged here with the `detail` of the event, never through `argTypes.action`, which logs a `CustomEvent` without it, and twice for a `fn()`.
- **A changed module that is not a story reloads the page**: Storybook accepts the update of the stories, and evaluating a component again would define its element twice.
- The specs run in the Vitest project `directives`, which has the decorators; `vitest.config.ts` resolves the virtual module. After a change try it in Chromium: args in place, the log, the reference page, `storybook build`.
