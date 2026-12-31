import { beforeEach, describe, expect, it, vi } from 'vitest';
import { onceXaendarIsUsed } from './xaendar-files';

const mocks = vi.hoisted(() => ({
  findFiles: vi.fn(),
  listeners: {} as Record<string, (event?: unknown) => unknown>,
  textDocuments: [] as unknown[],
  workspaceFolders: undefined as unknown[] | undefined,
  dispose: vi.fn()
}));

vi.mock('vscode', () => {
  const event = (name: string) => (listener: () => unknown) => {
    mocks.listeners[name] = listener;
    return { dispose: () => mocks.dispose(name) };
  };

  return {
    Disposable: { from: (...disposables: { dispose(): void }[]) => ({ dispose: () => disposables.forEach(disposable => disposable.dispose()) }) },
    RelativePattern: class {
      constructor(public readonly base: unknown, public readonly pattern: string) { }
    },
    workspace: {
      findFiles: mocks.findFiles,
      get workspaceFolders() {
        return mocks.workspaceFolders;
      },
      textDocuments: mocks.textDocuments,
      createFileSystemWatcher: () => ({ onDidCreate: event('create'), dispose: () => mocks.dispose('watcher') }),
      onDidOpenTextDocument: event('open'),
      onDidChangeWorkspaceFolders: event('folders')
    }
  };
});

/**
 * A document of the editor.
 */
function documentOf(path: string, scheme = 'file'): unknown {
  return { uri: { scheme, path } };
}

/**
 * A folder of the workspace.
 */
function folderOf(path: string, scheme = 'file'): unknown {
  return { uri: { scheme, path } };
}

/**
 * Waits for the search under way to answer.
 */
async function searched(): Promise<void> {
  await new Promise(resolve => setImmediate(resolve));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.textDocuments.length = 0;
  mocks.workspaceFolders = [folderOf('/a')];
  mocks.findFiles.mockResolvedValue([]);
});

describe('onceXaendarIsUsed', () => {
  it('calls back once the workspace is found to hold a file of Xaendar, and stops waiting', async () => {
    mocks.findFiles.mockResolvedValue(['xaendar.json']);
    const callback = vi.fn();

    onceXaendarIsUsed(callback);
    expect(callback).not.toHaveBeenCalled();
    await searched();

    expect(callback).toHaveBeenCalledTimes(1);
    expect(mocks.findFiles).toHaveBeenCalledExactlyOnceWith({ base: folderOf('/a'), pattern: '**/{xaendar.json,*.xd.component.ts,*.xd.component.html}' }, '**/node_modules/**', 1);
    expect(mocks.dispose.mock.calls.flat()).toEqual(['watcher', 'create', 'open', 'folders']);

    mocks.listeners['create']({ scheme: 'file' });
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('calls back at once, without a search, when a file of Xaendar is already open', () => {
    mocks.textDocuments.push(documentOf('/a/index.ts'), documentOf('/a/b.xd.component.html'));
    const callback = vi.fn();

    onceXaendarIsUsed(callback);

    expect(callback).toHaveBeenCalledTimes(1);
    expect(mocks.findFiles).not.toHaveBeenCalled();
  });

  it('waits in a project of something else, until a file is created', async () => {
    const callback = vi.fn();

    onceXaendarIsUsed(callback);
    await searched();
    expect(callback).not.toHaveBeenCalled();

    mocks.listeners['create']({ scheme: 'file' });
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('waits while the files of Xaendar are not on the disk, in a folder of a repository opened without a clone', async () => {
    mocks.findFiles.mockResolvedValue(['xaendar.json']);
    mocks.workspaceFolders = [folderOf('/a', 'vscode-vfs')];
    const callback = vi.fn();

    onceXaendarIsUsed(callback);
    await searched();
    mocks.listeners['create']({ scheme: 'vscode-vfs' });
    expect(mocks.findFiles).not.toHaveBeenCalled();
    expect(callback).not.toHaveBeenCalled();

    mocks.workspaceFolders.push(folderOf('/b'));
    mocks.listeners['folders']();
    await searched();
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('waits in a window without folders', async () => {
    mocks.workspaceFolders = undefined;
    const callback = vi.fn();

    onceXaendarIsUsed(callback);
    await searched();

    expect(callback).not.toHaveBeenCalled();
  });

  it('calls back when a file of Xaendar is opened, not for another file nor for the copy of a diff', async () => {
    const callback = vi.fn();

    onceXaendarIsUsed(callback);
    await searched();
    for (const document of [documentOf('/a/index.ts'), documentOf('/a/not-xaendar.json'), documentOf('/a/b.component.html'), documentOf('/a/b.xd.component.ts', 'git')]) {
      mocks.listeners['open'](document);
    }

    expect(callback).not.toHaveBeenCalled();
    mocks.listeners['open'](documentOf('/a/xaendar.json'));
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('searches again when a folder is added to the workspace', async () => {
    const callback = vi.fn();

    onceXaendarIsUsed(callback);
    await searched();
    mocks.findFiles.mockResolvedValue(['b.xd.component.ts']);
    mocks.listeners['folders']();
    await searched();

    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('never calls back once disposed, not even for the search under way', async () => {
    mocks.findFiles.mockResolvedValue(['xaendar.json']);
    const callback = vi.fn();

    onceXaendarIsUsed(callback).dispose();
    await searched();

    expect(callback).not.toHaveBeenCalled();
  });
});
