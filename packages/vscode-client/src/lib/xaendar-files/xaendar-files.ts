import { Disposable, RelativePattern, type TextDocument, type Uri, workspace } from 'vscode';

/**
 * The files only a project using Xaendar holds. The watchers of VS Code read no braces inside braces.
 */
const XAENDAR_FILES = '**/{xaendar.json,*.xd.component.ts,*.xd.component.html}';

/**
 * The path of one of {@link XAENDAR_FILES}.
 */
const XAENDAR_FILE = /(?:^|\/)(?:xaendar\.json|[^/]*\.xd\.component\.(?:ts|html))$/;

/**
 * Calls back once, as soon as the workspace holds a file of Xaendar or one is opened: now, when a file is created, or when
 * a folder is added to the workspace, whose files no watcher reports. The packages in `node_modules` do not count, nor do
 * the files that are not on the disk, as the ones of a repository opened without a clone: the language server reads the disk.
 *
 * @param callback - What to do then.
 * @returns What stops waiting.
 */
export function onceXaendarIsUsed(callback: () => void): Disposable {
  let waiting = true;

  /**
   * Stops waiting, then calls back unless it already did or was told to stop.
   */
  const found = (): void => {
    if (waiting) {
      subscriptions.dispose();
      callback();
    }
  };

  /**
   * Looks for a file of Xaendar in the folders of the workspace that are on the disk.
   */
  const search = async (): Promise<void> => {
    const folders = (workspace.workspaceFolders ?? []).filter(({ uri }) => isOnDisk(uri));
    const files = await Promise.all(folders.map(folder => workspace.findFiles(new RelativePattern(folder, XAENDAR_FILES), '**/node_modules/**', 1)));
    if (files.some(({ length }) => length)) {
      found();
    }
  };

  const watcher = workspace.createFileSystemWatcher(XAENDAR_FILES, false, true, true);
  const subscriptions = Disposable.from(
    watcher,
    watcher.onDidCreate(uri => isOnDisk(uri) && found()),
    workspace.onDidOpenTextDocument(document => isXaendarFile(document) && found()),
    workspace.onDidChangeWorkspaceFolders(search),
    { dispose: () => waiting = false }
  );

  if (workspace.textDocuments.some(isXaendarFile)) {
    found();
  } else {
    search();
  }

  return subscriptions;
}

/**
 * Tells whether a document is a file of Xaendar on the disk, not the copy a diff or the timeline shows.
 *
 * @param document - The document.
 * @returns Whether it is one.
 */
function isXaendarFile({ uri }: TextDocument): boolean {
  return isOnDisk(uri) && XAENDAR_FILE.test(uri.path);
}

/**
 * Tells whether a file is on the disk, where the language server reads it.
 *
 * @param uri - The URI of the file.
 * @returns Whether it is.
 */
function isOnDisk({ scheme }: Uri): boolean {
  return scheme === 'file';
}
