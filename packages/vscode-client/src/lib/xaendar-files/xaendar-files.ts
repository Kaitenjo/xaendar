import { Disposable, type TextDocument, workspace } from 'vscode';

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
 * a folder is added to the workspace, whose files no watcher reports. The packages in `node_modules` do not count.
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
   * Looks for a file of Xaendar in the workspace.
   */
  const search = async (): Promise<void> => {
    const files = await workspace.findFiles(XAENDAR_FILES, '**/node_modules/**', 1);
    if (files.length) {
      found();
    }
  };

  const watcher = workspace.createFileSystemWatcher(XAENDAR_FILES, false, true, true);
  const subscriptions = Disposable.from(
    watcher,
    watcher.onDidCreate(found),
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
  return uri.scheme === 'file' && XAENDAR_FILE.test(uri.path);
}
