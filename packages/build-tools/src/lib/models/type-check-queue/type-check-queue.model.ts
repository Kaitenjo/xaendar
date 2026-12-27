import { getOrInsertComputed } from '@xaendar/common';
import { getLanguageService } from '@xaendar/language-core';
import type { LanguageService, Program } from 'typescript';
import type { ErrorPayload } from 'vite';
import { registerDependency } from '../../registry/dependency-registry/dependency-registry';
import type { TemplateTypeCheck } from '../../types/template-type-check.type';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { collectProjectDependencies } from '../../utils/project-dependencies/project-dependencies.utils';
import { reportTemplateDiagnostics } from '../../utils/template-type-check/template-type-check.utils';
import { collectFileDiagnostics, formatTypeDiagnostics } from '../../utils/type-check/type-check.utils';

/**
 * How long the queue waits for the modules served to settle, in milliseconds: a module served meanwhile, a template or a
 * stylesheet too, moves the checks to the next pause, so that the files a page asks for are checked together, once the
 * page has them.
 *
 * N.B. Deliberate, for speed: measured on the site, 300 ms let the browser load a page before the checks run (5.7 s for
 * the home page, 10 s with 100 ms, which checked between the requests of the page). Do not shorten it.
 */
const QUIET_DELAY = 300;

/**
 * How long a check waits at most, in milliseconds, while modules keep being served: past it the checks run to their end.
 */
const MAX_DELAY = 30_000;

/**
 * How long the checks hold the thread at most, in milliseconds, before the server answers the requests received meanwhile.
 * A single check, or the program they all read, may take longer: TypeScript cannot be interrupted.
 */
const SLICE_DURATION = 25;

/**
 * The type-checks of the dev server, run in the background: the `transform` hook queues the files it serves and the
 * templates of their components, and serves them at once; the queue checks them once the modules served settle, all on
 * one program, logging the errors and showing them in the overlay of Vite, then watches and registers the files each
 * template depends on (see the `hotUpdate` hook).
 *
 * The checks run in slices of {@link SLICE_DURATION}, between which the server answers: once it serves another module, a
 * page is loading, and the checks left wait for the next pause.
 *
 * The errors are kept until a check finds them gone: every page is shown them, as it connects (a page loaded again, a
 * second tab) and after each run, and a file changing checks again the ones having some, which it may correct.
 *
 * N.B. Deliberate, for speed: a component is served before its template is checked, and a file with type errors is
 * served too, its errors reported a moment later. Checking each one as it was served made TypeScript rebuild the
 * program at every component, before answering the browser. Do not check them in the `transform` hook of the dev server.
 */
export class TypeCheckQueue {
  /**
   * The type-checks of the templates queued, by the path of their shim, one per component (several in a file declaring
   * several components): a component served again replaces its check.
   */
  private readonly _templates = new Map<string, TemplateTypeCheck>();
  /**
   * The TypeScript files queued, checked as a whole.
   */
  private readonly _files = new Set<string>();
  /**
   * The errors of the TypeScript files, by path. With the ones of the templates they are what is wrong in the project
   * now: the overlay of Vite shows its last message only, so they are sent together, once every check is done.
   */
  private readonly _fileErrors = new Map<string, readonly string[]>();
  /**
   * The errors of the templates, by the path of their shim, with the check that found them, run again as a file changes.
   */
  private readonly _templateErrors = new Map<string, { readonly check: TemplateTypeCheck, readonly errors: readonly string[] }>();
  /**
   * The errors of the components that could not be compiled, by the path of their file, already logged.
   */
  private readonly _failures = new Map<string, string[]>();
  /**
   * Whether the pages were shown errors, to remove once there are none.
   */
  private _shown = false;
  /**
   * The timer of the next run, `undefined` while nothing is queued or the checks are running.
   */
  private _timer: ReturnType<typeof setTimeout> | undefined;
  /**
   * When the queue last stopped being empty, as given by `Date.now()`, `undefined` while it is empty.
   */
  private _queuedSince: number | undefined;
  /**
   * Whether the checks are running, giving the thread back between their slices.
   */
  private _running = false;
  /**
   * Whether a module was served since the checks started running.
   */
  private _served = false;

  /**
   * @param _state - The plugin state: the compiler options and files of the project, the logger and the dev server.
   */
  constructor(private readonly _state: XaendarPluginState) {
    // Its page alone: the others were shown the errors already
    _state.server?.ws.on('connection', socket => {
      const payload = this._createPayload();
      if (payload) {
        this._shown = true;
        socket.send(JSON.stringify(payload));
      }
    });
  }

  /**
   * Queues the type-check of a template, replacing the one of the same component still queued.
   *
   * @param check - The type-check.
   */
  public queueTemplate(check: TemplateTypeCheck): void {
    this._templates.set(check.shimPath, check);
    this._schedule();
  }

  /**
   * Queues the type-check of a TypeScript file.
   *
   * @param fileName - The path of the file.
   */
  public queueFile(fileName: string): void {
    this._files.add(fileName);
    this._schedule();
  }

  /**
   * Shows an error of a component that could not be compiled, served without its render function: the browser would tell
   * only that it is missing. It stays until {@link clearFailure}.
   *
   * @param componentPath - The path of the file of the component.
   * @param error - The error, already logged.
   */
  public addFailure(componentPath: string, error: string): void {
    getOrInsertComputed(this._failures, componentPath, () => new Array<string>()).push(error);
    this._schedule();
  }

  /**
   * Forgets the errors of a component that could not be compiled, once it is compiled again.
   *
   * @param componentPath - The path of the file of the component.
   */
  public clearFailure(componentPath: string): void {
    this._failures.delete(componentPath);
  }

  /**
   * Tells the queue that the server is serving a module, whatever it is: the checks queued wait for the next pause. The
   * errors left are shown again then, since the update of a page removes the overlay.
   */
  public postpone(): void {
    if (this._hasChecks() || this._hasErrors()) {
      this._schedule();
    }
  }

  /**
   * Tells the queue that a file was created, changed or deleted: whatever has errors is checked again, since the file may
   * correct the ones of others, which are not served again.
   */
  public recheck(): void {
    if (!this._fileErrors.size && !this._templateErrors.size) {
      return;
    }

    for (const fileName of this._fileErrors.keys()) {
      this._files.add(fileName);
    }

    for (const [shimPath, { check }] of this._templateErrors) {
      // The one of a component served meanwhile is newer
      if (!this._templates.has(shimPath)) {
        this._templates.set(shimPath, check);
      }
    }

    this._schedule();
  }

  /**
   * Forgets the errors of a file and of the templates of its components, once it is served again or changed: the page
   * loaded again for it is not shown errors it may have corrected, and the checks the file queues as it is served find
   * the ones left.
   *
   * @param path - The path of the file.
   */
  public forget(path: string): void {
    this._fileErrors.delete(path);
    this.clearFailure(path);
    for (const [shimPath, { check }] of this._templateErrors) {
      if (check.componentPath === path) {
        this._templateErrors.delete(shimPath);
        this._templates.delete(shimPath);
      }
    }
  }

  /**
   * Drops the checks queued, e.g. when the dev server closes, and the errors found: checks running stop at the end of
   * their slice.
   */
  public cancel(): void {
    clearTimeout(this._timer);
    this._timer = undefined;
    this._queuedSince = undefined;
    this._templates.clear();
    this._files.clear();
    this._fileErrors.clear();
    this._templateErrors.clear();
    this._failures.clear();
  }

  /**
   * Tells whether errors are left.
   *
   * @returns Whether a file, a template or a component has errors.
   */
  private _hasErrors(): boolean {
    return this._failures.size > 0 || this._fileErrors.size > 0 || this._templateErrors.size > 0;
  }

  /**
   * Writes the message showing every error left in the overlay of Vite.
   *
   * @returns The message, `undefined` without errors.
   */
  private _createPayload(): ErrorPayload | undefined {
    if (!this._hasErrors()) {
      return undefined;
    }

    const errors = [...this._failures.values(), ...this._fileErrors.values()].flat();
    for (const template of this._templateErrors.values()) {
      errors.push(...template.errors);
    }

    return { type: 'error', err: { message: errors.join('\n\n'), stack: '', plugin: 'xaendar' } };
  }

  /**
   * Shows the errors left in every page, or removes the ones shown before once there are none: Vite removes its overlay
   * as an update comes, even an empty one. With no page open nothing is sent, since Vite would keep an error for the next
   * one, corrected meanwhile maybe: a page is shown the errors as it connects.
   */
  private _show(): void {
    const { server } = this._state;
    const payload = this._createPayload();
    if (server?.ws.clients.size && (payload || this._shown)) {
      server.environments.client.hot.send(payload ?? { type: 'update', updates: [] });
    }

    this._shown = !!payload;
  }

  /**
   * Tells whether a check is queued.
   *
   * @returns Whether a file or a template waits to be checked.
   */
  private _hasChecks(): boolean {
    return this._files.size > 0 || this._templates.size > 0;
  }

  /**
   * Schedules the next run after a pause of the modules served, at most {@link MAX_DELAY} after the queue stopped being
   * empty. The checks running are told instead, and schedule what they leave.
   */
  private _schedule(): void {
    const now = Date.now();
    this._queuedSince ??= now;
    if (this._running) {
      this._served = true;
      return;
    }

    clearTimeout(this._timer);
    this._timer = setTimeout(() => void this._run(), Math.max(0, Math.min(QUIET_DELAY, this._queuedSince + MAX_DELAY - now)));
    // A check left queued never keeps the process alive
    this._timer.unref();
  }

  /**
   * Runs the checks queued, giving the thread back after each slice, until none is left or a module is served, which moves
   * the others to the next pause. An error of the type-check itself is logged, never thrown, since nothing awaits the
   * run, and ends it.
   */
  private async _run(): Promise<void> {
    this._timer = undefined;
    this._running = true;
    this._served = false;
    try {
      while (this._hasChecks() && !(this._served && Date.now() < this._queuedSince! + MAX_DELAY)) {
        this._checkSlice();
        await new Promise(resolve => setImmediate(resolve));
      }
    } catch (error) {
      this._state.logError(error, 'Failed to type-check');
      this._files.clear();
      this._templates.clear();
    }

    this._running = false;
    if (this._hasChecks()) {
      this._schedule();
      return;
    }

    this._queuedSince = undefined;
    this._show();
  }

  /**
   * Checks the files, then the templates, taking each out of the queue, until {@link SLICE_DURATION} has passed. The
   * program is asked for at each slice: the files served since the one before change it.
   */
  private _checkSlice(): void {
    const { compilerOptions, projectFileNames } = this._state;
    const languageService = getLanguageService(compilerOptions, projectFileNames);
    const program = languageService.getProgram()!;
    const end = performance.now() + SLICE_DURATION;
    for (const fileName of this._files) {
      this._files.delete(fileName);
      this._checkFile(languageService, fileName);
      if (performance.now() >= end) {
        return;
      }
    }

    for (const [shimPath, check] of this._templates) {
      this._templates.delete(shimPath);
      // A shim removed since its check was queued (a file deleted): TypeScript would throw, ending the run
      if (program.getSourceFile(shimPath)) {
        this._checkTemplate(languageService, program, check);
      } else {
        this._templateErrors.delete(shimPath);
      }

      if (performance.now() >= end) {
        return;
      }
    }
  }

  /**
   * Checks a TypeScript file, reporting its errors in the terminal.
   *
   * @param languageService - The language service of the project.
   * @param fileName - The path of the file.
   */
  private _checkFile(languageService: LanguageService, fileName: string): void {
    const diagnostics = collectFileDiagnostics(languageService, fileName);
    if (!diagnostics.length) {
      this._fileErrors.delete(fileName);
      return;
    }

    const error = `[TypeChecker] Type check failed\n${formatTypeDiagnostics(diagnostics)}`;
    this._state.logError('', error);
    this._fileErrors.set(fileName, [error]);
  }

  /**
   * Checks a template, reporting its errors in the terminal, then watches and registers the files it depends on.
   *
   * @param languageService - The language service of the project.
   * @param program - Its program, which holds the shim of the template.
   * @param check - The type-check of the template.
   */
  private _checkTemplate(languageService: LanguageService, program: Program, check: TemplateTypeCheck): void {
    const { componentPath, shimPath } = check;
    const { compilerOptions, server } = this._state;
    const logger = server?.config.logger ?? console;
    const errors = reportTemplateDiagnostics(message => logger.warn(`[plugin xaendar] ${message}`), this._state, languageService, check);
    if (errors) {
      this._templateErrors.set(shimPath, { check, errors });
    } else {
      this._templateErrors.delete(shimPath);
    }

    const dependencies = collectProjectDependencies(program, shimPath, compilerOptions);
    for (let i = 0; i < dependencies.length; i++) {
      const dependency = dependencies[i];
      if (dependency !== componentPath) {
        server?.watcher.add(dependency);
        registerDependency(dependency, componentPath);
      }
    }
  }
}
