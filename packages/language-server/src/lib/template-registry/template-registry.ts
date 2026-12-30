import { getOrInsertComputed } from '@xaendar/common';
import { extractComponentsMetadataFromSourceFile } from '@xaendar/compiler';
import { COMPONENT_FILE_SUFFIX, normalizeFileName, readDocument } from '@xaendar/language-core';
import fg from 'fast-glob';
import { dirname, resolve } from 'node:path';
import { createSourceFile, ScriptTarget } from 'typescript';

/**
 * Bidirectional template ↔ component index of a workspace, so that a template can be type-checked against the
 * classes using it wherever they live: built once at startup (see `build`) and kept up to date with the files
 * and the folders watched by the client and the component files open in the editor (see `index`, `indexFolder`).
 */
export class TemplateRegistry {
  /**
   * The components using each template, keyed by the normalized path of the template: the file of each component
   * mapped to the names of its classes using the template.
   */
  private readonly _components = new Map<string, Map<string, string[]>>();
  /**
   * The templates used by each component file, keyed by its normalized path.
   */
  private readonly _templates = new Map<string, Set<string>>();

  /**
   * Indexes every component file of the workspace folders.
   *
   * @param workspaceRoots - The absolute paths of the workspace folders.
   */
  public async build(workspaceRoots: readonly string[]): Promise<void> {
    for (let i = 0; i < workspaceRoots.length; i++) {
      await this.indexFolder(workspaceRoots[i]);
    }
  }

  /**
   * Indexes every component file of a folder, e.g. a workspace folder or a folder created, moved or renamed.
   *
   * @param folder - The absolute path of the folder.
   * @param deep - Whether the component files of its subfolders are indexed too, as by default.
   */
  public async indexFolder(folder: string, deep = true): Promise<void> {
    // A directory that cannot be read (e.g. the volume of a container) is skipped instead of failing the whole search
    const componentFiles = await fg(`**/*${COMPONENT_FILE_SUFFIX}`, { cwd: folder, absolute: true, ignore: ['**/node_modules/**', '**/dist/**'], suppressErrors: true, deep: deep ? Infinity : 1 });
    for (let i = 0; i < componentFiles.length; i++) {
      await this.index(componentFiles[i]);
    }
  }

  /**
   * Removes from the index every component file of a folder, e.g. a folder deleted, moved or renamed: the client reports
   * only the folder.
   *
   * @param folder - The absolute path of the folder.
   * @returns `true` if it held a component file of the index.
   */
  public removeFolder(folder: string): boolean {
    const prefix = `${normalizeFileName(folder)}/`;
    const componentKeys = [...this._templates.keys()].filter(componentKey => componentKey.startsWith(prefix));
    for (let i = 0; i < componentKeys.length; i++) {
      this.remove(componentKeys[i]);
    }

    return componentKeys.length > 0;
  }

  /**
   * Indexes (or indexes again) a component file, reading the `templateUrl` of each component it declares: to be
   * called when the file is created or changed, also while unsaved, since a `templateUrl` may have changed.
   *
   * @param componentPath - The absolute path of the component file.
   */
  public async index(componentPath: string): Promise<void> {
    const templates = await readTemplates(componentPath);
    // Replaced at once: a template asked for meanwhile finds what was known, and a file indexed twice together is held once
    this.remove(componentPath);
    if (!templates) {
      return;
    }

    for (const [templateKey, classNames] of templates) {
      getOrInsertComputed(this._components, templateKey, () => new Map()).set(componentPath, classNames);
    }

    this._templates.set(normalizeFileName(componentPath), new Set(templates.keys()));
  }

  /**
   * Removes a component file from the index, e.g. when it is deleted.
   *
   * @param componentPath - The absolute path of the component file.
   */
  public remove(componentPath: string): void {
    const componentKey = normalizeFileName(componentPath);
    const templateKeys = this._templates.get(componentKey);
    if (templateKeys?.size) {
      for (const templateKey of templateKeys) {
        const components = this._components.get(templateKey)!;
        const fileNames = [...components.keys()].filter(fileName => normalizeFileName(fileName) === componentKey);
        for (let j = 0; j < fileNames.length; j++) {
          components.delete(fileNames[j]);
        }

        if (!components.size) {
          this._components.delete(templateKey);
        }
      }
    }

    this._templates.delete(componentKey);
  }

  /**
   * Returns the components using a template.
   *
   * @param templatePath - The absolute path of the template.
   * @returns The file of each component mapped to the names of its classes using the template, `undefined` if no component uses it.
   */
  public resolve(templatePath: string): ReadonlyMap<string, readonly string[]> | undefined {
    return this._components.get(normalizeFileName(templatePath));
  }
}

/**
 * Reads the templates of the components a file declares.
 *
 * @param componentPath - The absolute path of the component file.
 * @returns The names of the classes using each template, by its normalized path, `undefined` for a file that cannot be read
 *   or whose metadata cannot be extracted: its templates report it when it is fixed.
 */
async function readTemplates(componentPath: string): Promise<Map<string, string[]> | undefined> {
  const text = readDocument(componentPath);
  if (text === undefined) {
    return undefined;
  }

  let metadatas: Awaited<ReturnType<typeof extractComponentsMetadataFromSourceFile>>;
  try {
    metadatas = await extractComponentsMetadataFromSourceFile(createSourceFile(componentPath, text, ScriptTarget.Latest, true));
  } catch {
    return undefined;
  }

  const templates = new Map<string, string[]>();
  if (metadatas?.size) {
    for (const [className, { templateUrl }] of metadatas) {
      // A customized built-in element without a template has none to index
      if (templateUrl) {
        getOrInsertComputed(templates, normalizeFileName(resolve(dirname(componentPath), templateUrl)), () => []).push(className);
      }
    }
  }

  return templates;
}
