import { isAbsolute, relative, resolve, sep } from 'node:path';
import { build, resolveConfig, type Rolldown } from 'vite';
import { createPlugins } from '../plugins';
import { readXaendarConfig, resolveSsrPaths } from '../xaendar-config/xaendar-config.utils';

/**
 * Builds the project with the shared plugins: the application for the browser, as its Vite configuration declares it,
 * then, when the `xaendar.json` declares the rendering on the server, its entry for the server, into the folder of the
 * build of the server, which is emptied first.
 *
 * Exits the process with code `1`, building nothing, when the folder of the build of the server holds the one of the
 * browser (`"outDir": "dist"`), whose files its build would remove. The dependencies of the server build stay imports of the packages, so that the server loads a
 * single copy of `@xaendar/core`, the one of the project.
 *
 * @param staticReport - Whether the build tells what keeps each interactive component in the bundle of the browser.
 * @returns A promise resolving once the project is built, to the absolute path of the entry of the server built, as
 *   Vite names it (`.mjs` in a package not declaring `"type": "module"`), `undefined` without rendering on the server.
 */
export async function buildProject(staticReport?: boolean): Promise<string | undefined> {
  const ssr = readXaendarConfig()?.ssr;
  const ssrPaths = ssr && resolveSsrPaths(ssr);
  if (ssrPaths) {
    // The build of the server empties its folder: one holding the build of the browser would remove it
    const { root, build: { outDir: clientOutDir } } = await resolveConfig({}, 'build', 'production');
    const clientDir = resolve(root, clientOutDir);
    const path = relative(ssrPaths.outDir, clientDir);
    if (path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path)) {
      console.error(`✖  The folder of the build of the server, ${ssrPaths.outDir}, holds the one of the browser, ${clientDir}, which its build would empty: give ssr.outDir of xaendar.json a folder of its own.`);
      process.exit(1);
    }
  }

  await build({ plugins: createPlugins(staticReport) });
  if (!ssrPaths) {
    return undefined;
  }

  const { entry, outDir } = ssrPaths;
  // Never watched, whatever the configuration says: the build gives its files
  const output = await build({
    plugins: createPlugins(),
    build: { ssr: entry, outDir, emptyOutDir: true, copyPublicDir: false, watch: null }
  }) as Rolldown.RolldownOutput | Rolldown.RolldownOutput[];
  const outputs = Array.isArray(output) ? output : [output];
  for (let i = 0; i < outputs.length; i++) {
    const chunk = outputs[i].output.find(file => file.type === 'chunk' && file.isEntry);
    if (chunk) {
      return resolve(outDir, chunk.fileName);
    }
  }

  return undefined;
}
