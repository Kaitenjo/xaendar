import { copyFile, readdir, stat } from 'node:fs/promises';

/**
 * The texts a package is published with, in the root of its folder: its README, its license, the notices the license asks to
 * keep and its changelog, one for each language or license too (`README.it.md`, `LICENSE-APACHE-2.0`, `COPYING.LESSER`).
 */
const PACKAGE_TEXT = /^(?:readme|licen[cs]e|copying|notice|changelog)(?:[._-].*)?$/i;

/**
 * The files that may be so named without being a text: a module, a template or a stylesheet of the library (`notice.ts`), a
 * configuration, the backup of an editor.
 */
const NO_TEXT = /(?:\.(?:[cm]?[jt]sx?|html|css|less|s[ac]ss|json|ya?ml)|~)$/i;

/**
 * The ones holding a license.
 */
const LICENSE_TEXT = /^(?:licen[cs]e|copying)/i;

/**
 * Copies the texts of a library into its package, whatever the case and the extension of their names, as npm publishes them
 * from the folder of a package. A library without a license takes the one of its workspace, as pnpm publishes it: most of the
 * licenses ask to be distributed with the code.
 *
 * @param root - The folder of the library.
 * @param workspace - The folder of the workspace.
 * @param outDir - The folder of the package.
 * @returns A promise resolving once the texts are copied.
 */
export async function copyLibraryTexts(root: string, workspace: string, outDir: string): Promise<void> {
  const texts = await listTexts(root);
  if (!texts.some(name => LICENSE_TEXT.test(name))) {
    await copyTexts(workspace, (await listTexts(workspace)).filter(name => LICENSE_TEXT.test(name)), outDir);
  }

  await copyTexts(root, texts, outDir);
}

/**
 * Lists the texts of a folder, the ones reached through a link too, as a library links the license of its workspace.
 *
 * @param folder - The folder.
 * @returns The names of the files.
 */
async function listTexts(folder: string): Promise<string[]> {
  const texts = new Array<string>();
  const names = await readdir(folder);
  for (let i = 0; i < names.length; i++) {
    if (PACKAGE_TEXT.test(names[i]) && !NO_TEXT.test(names[i]) && (await stat(`${folder}/${names[i]}`)).isFile()) {
      texts.push(names[i]);
    }
  }

  return texts;
}

/**
 * Copies some files of a folder into another one.
 *
 * @param folder - The folder.
 * @param names - The names of the files.
 * @param outDir - The other folder.
 * @returns A promise resolving once the files are copied.
 */
async function copyTexts(folder: string, names: readonly string[], outDir: string): Promise<void> {
  for (let i = 0; i < names.length; i++) {
    await copyFile(`${folder}/${names[i]}`, `${outDir}/${names[i]}`);
  }
}
