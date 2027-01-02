import { compile, ComponentMembers, type ComponentMetadata, extractComponentMembers, extractComponentsMetadataFromSourceFile, findHostDirectiveErrors, findWebComponentErrors, findWebComponentWarnings, getDirectiveDeclarations, getWebComponentDecorators, TemplateError, TypeCheckResult, type WebComponentError } from '@xaendar/compiler';
import { createShim, findExportName, getLanguageService, registerRealFile } from '@xaendar/language-core';
import MagicString from 'magic-string';
import { readFile } from 'node:fs/promises';
import { dirname, relative } from 'node:path';
import { createSourceFile, isClassDeclaration, isDecorator, ScriptKind, ScriptTarget, SyntaxKind, type SourceFile } from 'typescript';
import type { HookHandler, Plugin } from 'vite';
import { COMPONENT_TS_FILE_RE } from '../../costants/component-filename-regex';
import { PRELOAD_HELPER_MODULE, PRELOAD_RETRY_CODE } from '../../costants/preload-retry';
import { TS_FILE_RE } from '../../costants/ts-file-regex';
import { TypeCheckQueue } from '../../models/type-check-queue/type-check-queue.model';
import { getClientModuleFiles } from '../../registry/client-module-registry/client-module-registry';
import { clearDependenciesForComponent, registerDependency } from '../../registry/dependency-registry/dependency-registry';
import { clearComponentToImports, registerImport } from '../../registry/import-registry/import-registry';
import { clearMetadataForFile, registerMetadata } from '../../registry/metadata-registry/metadata-registry';
import { registerShim, removeShims } from '../../registry/shim-registry/shim-registry';
import { clearStyleDependenciesForComponent, registerStyleDependency } from '../../registry/style-registry/style-registry';
import { registerTemplatePath, removeComponentPath } from '../../registry/template-registry/template-registry';
import { registerTransformedFile, setFailedComponent } from '../../registry/transform-registry/transform-registry';
import type { RenderRegistration } from '../../types/render-registration.type';
import type { TemplateTypeCheck } from '../../types/template-type-check.type';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { generateSignalNames } from '../../utils/devtools/devtools.utils';
import { enableOptionalFeatures } from '../../utils/optional-features/optional-features.utils';
import { resolvePosixPath } from '../../utils/path/path.utils';
import { collectProjectDependencies } from '../../utils/project-dependencies/project-dependencies.utils';
import { removeTemplateOptions } from '../../utils/template-options/template-options.utils';
import { reportTemplateDiagnostics } from '../../utils/template-type-check/template-type-check.utils';
import { findWorkspaceLibrary } from '../../utils/workspace-libraries/workspace-libraries.utils';
import { claimSelectors, createStyleModuleSpecifier, createTemplateModuleSpecifier, describeTemplateWarning, extractImportedComponentPaths, generateStaticModule, getImportOrExtract, getMetadataOrExtract, injectDevSource, injectTemplate } from '../plugin-utils/plugin.utils';

/**
 * Vite plugin `transform` hook: the modules go through {@link createComponentTransformHook}; with the `devtools` option the
 * dev server then makes the ones the browser loads tell the devtools the names of their signals (see
 * `generateSignalNames`). In the build of an application, the module of Vite preloading the files of the `import()`s also
 * asks again for the ones that failed (see `PRELOAD_RETRY_CODE`).
 *
 * @param state - The shared plugin state (compiler host, project compiler options/file names).
 * @returns The `transform` hook handler.
 */
export function createTransformHook(state: XaendarPluginState): NonNullable<HookHandler<Plugin['transform']>> {
  const transformComponent = createComponentTransformHook(state);
  return async function transform(this, code, path) {
    if (path === PRELOAD_HELPER_MODULE) {
      return state.modulePreload ? { code: code + PRELOAD_RETRY_CODE, map: null } : null;
    }

    const result = await transformComponent.call(this, code, path);
    const names = state.devtools && this.environment.config.consumer === 'client' ? generateSignalNames(path, code) : '';
    if (!names) {
      return result;
    }

    // Added after the last line, so the map still holds. A component that failed is served as it is
    return { map: null, ...result, code: (result?.code ?? code) + names };
  };
}

/**
 * Vite plugin `transform` hook: for every Xaendar component declared in a `.xd.component.ts`
 * file, resolves its template and style files, extracts its component members, type-checks the
 * template against the component class, and injects the render function/stylesheet imports and
 * registration into the transpiled output.
 *
 * In the dev server, the class of every component and directive is also given the path of its file (see
 * `injectDevSource`), so that the class its file creates when evaluated again replaces the one registered before.
 *
 * A component that cannot be compiled is left without its render function: its errors are logged, all the ones of its
 * template, and the other components are compiled too, so that a build tells the errors of every one before it fails (see
 * the `buildEnd` hook); the dev server shows them in the overlay of Vite until they are corrected.
 * So is a component declared in a TypeScript file not following the convention, or whose `@WebComponent` options
 * are not string literals, as they are read from the source code.
 *
 * In the dev server, every TypeScript file of the program is also type-checked once it is served, together with the
 * templates (see `TypeCheckQueue`): a file with type errors is served too, and its errors reach the terminal and the
 * overlay of Vite a moment later. Every module served, of any kind, postpones the checks queued. In a build, the whole
 * program is checked by the `buildEnd` hook, and so are the templates, all together, outside of the watch mode, which
 * checks each template as it is served. Nothing is type-checked for the specs of Vitest (see `XaendarPluginState['specs']`):
 * a template that does not compile is told there too.
 *
 * The strategy of the environment (see `XaendarPluginState['strategies']`) gives the registration and whether anything
 * is type-checked: for the rendering on the server, a component registers its modules compiled for the server via
 * `_defineServerRender`, and nothing is type-checked, since the environment of the browser checks the same files.
 *
 * Under Vitest, the browser (happy-dom, browser mode) of a project or library rendering on the server registers both on
 * each class of a component rendering there: `_defineRender` with its modules, then `_defineServerRender` with the
 * modules compiled for the server (the `server` flag of their ids, see `createTemplateModuleSpecifier`), so that a spec
 * renders the component into HTML and hydrates that HTML. The registries are distinct (core's and the one of
 * `@xaendar/ssr`): each side reads its own. Nothing changes outside Vitest, nor in its server environment (a spec file of
 * the `node` environment), which registers the render of the server alone.
 *
 * In the build of a project rendering on the server, the module of the static components is checked as any other one,
 * then compiled for the browser to the imports of the components they render: their classes are not defined, and their
 * elements stay the HTML of the server.
 *
 * @param state - The shared plugin state (compiler host, project compiler options/file names, logger).
 * @returns The handler, giving `null` for a module left as it is.
 */
function createComponentTransformHook(state: XaendarPluginState): (this: ThisParameterType<NonNullable<HookHandler<Plugin['transform']>>>, code: string, componentPath: string) => Promise<{ code: string, map: ReturnType<MagicString['generateMap']> | { mappings: '' } } | null> {
  return async function transform(this, code, componentPath) {
    // Whatever the module, a page is loading: the type-checks queued wait, so that the server answers it first
    state.typeCheckQueue?.postpone();

    // A virtual module of another plugin (`\0virtual:thing.ts`) is no file of the project
    if (componentPath.startsWith('\0')) {
      return null;
    }

    const queryIndex = componentPath.indexOf('?');
    // The dev server transforms a file for the environment evaluating it, whatever the query of its module
    if (!state.isBuild) {
      registerTransformedFile(this.environment.name, queryIndex === -1 ? componentPath : componentPath.slice(0, queryIndex));
    }

    // A module read with a query (`App.vue?vue&lang.ts`) is not the file: its source cannot be read from the disk
    if (queryIndex !== -1) {
      return null;
    }

    const strategy = state.strategies[this.environment.config.consumer];
    // The dev server serves the file at once, its type-check reporting the errors a moment later (see TypeCheckQueue)
    const checksLater = !state.isBuild && !state.specs && strategy.typeCheck;
    if (checksLater && TS_FILE_RE.test(componentPath)) {
      (state.typeCheckQueue ??= new TypeCheckQueue(state)).queueFile(componentPath);
    }

    if (!state.isBuild) {
      setFailedComponent(this.environment.name, componentPath, false);
    }

    // The environment type-checking shows the errors: the server compiles the same files, once a page is rendered again
    const queue = checksLater ? state.typeCheckQueue : undefined;
    queue?.clearFailure(componentPath);

    /**
     * Logs an error of the component, shown over the pages of the dev server too.
     *
     * @param error - The error, an empty string when the message tells everything.
     * @param message - The message telling what failed.
     */
    const report = (error: unknown, message: string): void => {
      state.logError(error, message);
      queue?.addFailure(componentPath, error ? `${message}\n${error}` : message);
    };

    // Whether a component of the file has errors: the others are checked too
    let failed = false;
    /**
     * Leaves the component without its render function, once its errors are reported: a build fails at its end, once
     * the errors of the other components are known too, and at once in the environment of the server, which checks
     * nothing there. The dev server compiles it again once a TypeScript file changes, which may correct it (see the
     * `hotUpdate` hook).
     *
     * @returns `null`, leaving the code untouched.
     */
    const fail = (): null => {
      failed = true;
      if (!state.isBuild) {
        setFailedComponent(this.environment.name, componentPath, true);
      } else if (strategy.typeCheck) {
        (state.failedComponents ??= new Set()).add(componentPath);
      } else {
        this.error(`Failed to compile component - ${componentPath}`);
      }

      return null;
    };

    const componentFile = COMPONENT_TS_FILE_RE.test(componentPath);
    // The decorators are read from the source code: the code received here has already been transpiled by Babel
    if (!componentFile && !(TS_FILE_RE.test(componentPath) && code.includes('WebComponent'))) {
      return markDirectives(state, code, componentPath);
    }

    const tsSource = createSourceFile(componentPath, await readFile(componentPath, 'utf8'), ScriptTarget.Latest, true);
    // A component of a library of the workspace is compiled with the options of the library
    const library = findWorkspaceLibrary(state.libraries, componentPath);
    const ssr = library ? library.ssr : !!state.ssr;
    const errors = findWebComponentErrors(tsSource, componentFile, ssr, state.compilerOptions);
    // The host directives are checked only once the options can be read
    const hostDirectiveErrors = componentFile && !errors.length ? findHostDirectiveErrors(tsSource, state.compilerOptions) : undefined;
    if (hostDirectiveErrors?.length) {
      for (let i = 0; i < hostDirectiveErrors.length; i++) {
        errors.push(hostDirectiveErrors[i]);
      }
    }

    if (errors.length) {
      for (let i = 0; i < errors.length; i++) {
        report('', describeProblem(errors[i], tsSource));
      }
      return fail();
    }

    if (!componentFile) {
      return markDirectives(state, code, componentPath, tsSource);
    }

    // An input named like an attribute every element reflects and a base class the compiler cannot read are warnings, once, in the environment type-checking
    if (strategy.typeCheck) {
      const warnings = findWebComponentWarnings(tsSource, state.compilerOptions);
      for (let i = 0; i < warnings.length; i++) {
        this.warn(describeProblem(warnings[i], tsSource));
      }
    }

    const metadatas = await extractComponentsMetadataFromSourceFile(tsSource, state.compilerOptions) ?? new Map<string, ComponentMetadata>();
    // The ones of the classes a function declares too, which have no metadata: they still need what their options use
    const decorators = getWebComponentDecorators(tsSource);
    if (!metadatas.size && !decorators.length) {
      // The file is named as the one of a component, but declares none: there is nothing to compile
      return markDirectives(state, code, componentPath, tsSource);
    }

    // clear stale keys from a prior edit (e.g. a renamed className/selector) before re-registering
    clearMetadataForFile(componentPath);
    clearComponentToImports(componentPath);
    clearStyleDependenciesForComponent(componentPath);
    removeComponentPath(componentPath);
    /*
      The shims of the classes the file no longer declares, and the dependencies of the component: the environment of
      the server checks no template, so it keeps the ones the check of the browser registered (the files of the types
      it reads), which it would not register again; the files of the base classes it registers are the same
    */
    if (strategy.typeCheck) {
      clearDependenciesForComponent(componentPath);
      removeShims(componentPath);
    }

    /*
      Parsed once from the ORIGINAL (pre-injection) text and shared across every
      component in the file, so every MagicString edit below is addressed against
      offsets that never shift - see injectTemplate() for why that matters.
    */
    const jsSourceFile = createSourceFile(componentPath, code, ScriptTarget.Latest, true, ScriptKind.JS);
    const magicString = new MagicString(code);

    const moduleImports = new Map<string, string>();
    /*
      Under Vitest the browser registers the render of the server too, on the same class, imported under another name
      from the modules compiled for the server: a spec renders the component into HTML, then hydrates that HTML
    */
    const serverRegistration: RenderRegistration | undefined = state.specs && ssr && !strategy.server && state.strategies.server.server
      ? { ...state.strategies.server.registration, renderName: 'serverRender' }
      : undefined;
    for (const [className, metadata] of metadatas.entries()) {
      const { styleUrls, templateUrl } = metadata;
      // A selector can be defined only once at runtime: it must not be shared with any other component
      const selectorConflict = await claimSelectors(metadata);
      if (selectorConflict) {
        report('', selectorConflict);
        fail();
        continue;
      }

      // TODO className is not unique, we can't use it as a key for the metadata cache
      registerMetadata(className, metadata);
      // The development server evaluates the file again when it changes: its class replaces the one of its selector
      if (!state.isBuild) {
        try {
          injectDevSource(magicString, jsSourceFile, className, componentPath);
        } catch (err) {
          report(err, `Failed to mark the class of ${componentPath}`);
          return fail();
        }
      }

      // A customized built-in element without a template renders nothing: there is nothing to compile
      if (!templateUrl) {
        continue;
      }

      /*
        componentPath is a posix path (Vite module id), but resolve() emits backslashes on Windows:
        paths must stay posix to match the registry keys looked up from Vite ids and TS file names.
      */
      const folder = dirname(componentPath);
      const templatePath = resolvePosixPath(folder, templateUrl);
      /*
        Registered even when missing, so that the hotUpdate hook compiles the component again once the template
        is created. It is not watched until it exists: the dev server would resolve the missing file as an import
      */
      registerTemplatePath(templatePath, componentPath);
      allowModuleFile(state, templatePath);
      if (!state.host.fileExists(templatePath)) {
        report('', `Could not find template at ${templatePath}`);
        fail();
        continue;
      }

      this.addWatchFile(templatePath);
      // ! is a safe assertion because we check if the fileExists before reading it
      const templateSource = state.host.readFile(templatePath)!;

      const importedPaths = extractImportedComponentPaths(templateSource, dirname(templatePath), state.compilerOptions);
      for (let j = 0; j < importedPaths.length; j++) {
        const importedPath = importedPaths[j];
        if (state.host.fileExists(importedPath)) {
          this.addWatchFile(importedPath);
          registerImport(importedPath, componentPath);
        }
      }

      /*
        Each stylesheet is compiled once per style file in its own module (see the load hook), which watches every file
        it depends on: the styles of the project first, for a component of the project, then the ones of the component.
      */
      const stylePaths = library ? [] : state.styles.map(style => resolvePosixPath(state.root, style));
      if (styleUrls?.length) {
        for (let j = 0; j < styleUrls.length; j++) {
          stylePaths.push(resolvePosixPath(folder, styleUrls[j]));
        }
      }

      const styleModuleSpecifiers = new Array<string>();
      for (let j = 0; j < stylePaths.length; j++) {
        const stylePath = stylePaths[j];
        // Registered even when missing, like the template, so that the hotUpdate hook compiles the component once it is created
        registerStyleDependency(stylePath, componentPath);
        allowModuleFile(state, stylePath);
        if (!state.host.fileExists(stylePath)) {
          report('', `Could not find style at ${stylePath}`);
          fail();
          continue;
        }

        styleModuleSpecifiers.push(createStyleModuleSpecifier(toModulePath(state, stylePath)));
      }

      let componentMembers: ComponentMembers;
      try {
        componentMembers = extractComponentMembers(tsSource, metadata.typescriptNodes.klass, state.compilerOptions, state.extensions?.registry);
      } catch (err) {
        report(err, `Failed to compile template - ${templatePath}`);
        fail();
        continue;
      }

      let typecheckBody: TypeCheckResult | undefined;
      let templateFailed = false;
      try {
        /*
          Only the type-check is performed here, as it depends on the component class.
          The render function is compiled once per template in its own module (see the load hook).
        */
        if (strategy.typeCheck) {
          const { errors: templateErrors, ...typeCheck } = await compile(templateSource, {
            baseDir: dirname(templatePath),
            tolerant: true,
            shadowingMembers: componentMembers.shadowingMembers,
            reactiveMembers: componentMembers.reactiveMembers,
            customElements: library ? library.customElements : state.customElements,
            // Nothing of a component left to the browser is HTML the parser reads
            ssr: ssr && metadata.clientOnly ? undefined : ssr,
            strictEvents: library?.strictEvents ?? state.strictEvents,
            // A library declares no security: its templates must work in any project, so they are checked with the defaults
            security: library ? undefined : state.security,
            extensions: state.extensions?.registry,
            cache: {
              getOrInsert: (classNameOrSelector, path) => getMetadataOrExtract(classNameOrSelector, path, state.compilerOptions),
              getImport: (imported, local, baseDir, path) => getImportOrExtract(imported, local, baseDir, path, state.compilerOptions, state.extensions?.registry),
              set: registerMetadata
            }
          });
          typecheckBody = typeCheck;
          for (let j = 0; j < templateErrors.length; j++) {
            const error = templateErrors[j];
            report('', `[TypeChecker] Failed to compile template - ${templatePath}\n${error instanceof TemplateError ? describeTemplateWarning(templateSource, { span: error.span, message: error.detail }) : error.message}`);
          }
          templateFailed = templateErrors.length > 0;
        }
      } catch (err) {
        report(err, `Failed to compile template - ${templatePath}`);
        templateFailed = true;
      }

      if (templateFailed) {
        fail();
        if (state.isBuild) {
          (state.failedTemplates ??= new Set()).add(templatePath);
        }
      }

      /*
        The component members also depend on the classes the component inherits from: watching their files
        re-runs the transform in build watch mode, while the registry lets the hotUpdate hook fully
        invalidate the component in dev mode, where a statically imported file is only soft-invalidated.
      */
      for (let j = 0; j < componentMembers.dependencies.length; j++) {
        const dependency = componentMembers.dependencies[j];
        // Vite refuses a file which does not exist, as the one of a base class not written yet: the registry waits for it
        if (state.host.fileExists(dependency)) {
          this.addWatchFile(dependency);
        }
        registerDependency(dependency, componentPath);
      }

      try {
        const { reactiveMembers, shadowingMembers } = componentMembers;
        injectTemplate(magicString, jsSourceFile, moduleImports, className, createTemplateModuleSpecifier(toModulePath(state, templatePath), reactiveMembers, shadowingMembers), strategy.registration, styleModuleSpecifiers.length ? styleModuleSpecifiers : undefined, strategy.server ? getClientModuleFiles(componentPath) : undefined);
        if (serverRegistration) {
          injectTemplate(magicString, jsSourceFile, moduleImports, className, createTemplateModuleSpecifier(templatePath, reactiveMembers, shadowingMembers, true), serverRegistration, stylePaths.length ? stylePaths.map(path => createStyleModuleSpecifier(path, true)) : undefined);
        }
      } catch (err) {
        report(err, `Failed to inject template into component - ${componentPath}`);
        return fail();
      }

      // The environment of the server leaves the type-check to the one of the browser, which checks the same component, and no spec has any
      if (!typecheckBody || state.specs) {
        continue;
      }

      registerRealFile(componentPath);

      // A default export, or one renaming the class, is imported by the shim under its name
      const shim = createShim(new Map([[componentPath, [{ name: className, exportName: findExportName(tsSource, metadata.typescriptNodes.klass) ?? className }]]]), typecheckBody);
      registerShim(componentPath, shim.path);
      const check: TemplateTypeCheck = { componentPath, templatePath, templateSource, shimPath: shim.path, bodyLineOffset: shim.bodyLineOffset, typeCheck: typecheckBody };
      /*
        N.B. Deliberate, for speed: a build (outside of the watch mode, which watches the files each check reads) leaves
        the check to the buildEnd hook, which runs the checks of every template on one program. Asking the diagnostics
        here gave every component a shim the program did not have, which TypeScript rebuilt then from scratch, at every
        component: two fifths of the time of a build. Do not check the templates of a build here
      */
      if (!state.isBuild) {
        (state.typeCheckQueue ??= new TypeCheckQueue(state)).queueTemplate(check);
        continue;
      }

      if (!this.meta.watchMode) {
        (state.pendingTypeChecks ??= []).push(check);
        continue;
      }

      const languageService = getLanguageService(state.compilerOptions, state.projectFileNames);
      const errors = reportTemplateDiagnostics(message => this.warn(message), state, languageService, check);

      /*
        The type-check reads files the dev server does not relate to the component, as the ones holding only
        types: watching them re-runs the transform, and the registry lets the hotUpdate hook invalidate it
      */
      const projectDependencies = collectProjectDependencies(languageService.getProgram()!, shim.path, state.compilerOptions);
      for (let j = 0; j < projectDependencies.length; j++) {
        const dependency = projectDependencies[j];
        if (dependency !== componentPath) {
          this.addWatchFile(dependency);
          registerDependency(dependency, componentPath);
        }
      }

      if (errors) {
        fail();
      }
    }

    // A build goes on with the modules the component imports, whose errors it tells too
    if (failed && !state.isBuild) {
      return null;
    }

    // The directives a component file declares too
    if (!state.isBuild) {
      try {
        injectDirectiveDevSources(magicString, jsSourceFile, tsSource, componentPath);
      } catch (err) {
        report(err, `Failed to mark the class of ${componentPath}`);
        return fail();
      }
    }

    const renderedModules = strategy.server ? undefined : state.staticComponents?.modules.get(componentPath);
    if (renderedModules) {
      return { code: generateStaticModule(renderedModules, metadatas.values()), map: { mappings: '' } };
    }

    enableOptionalFeatures(magicString, decorators, !!strategy.server);
    fixDecoratorExport(magicString, jsSourceFile);
    if (state.isBuild) {
      removeTemplateOptions(magicString, jsSourceFile, metadatas.values());
    }

    return {
      code: magicString.toString(),
      map: magicString.generateMap({ source: componentPath, includeContent: true, hires: true })
    };
  };
}

/**
 * Describes a problem of a `@WebComponent` for the terminal, with the line and the column of the file it is at.
 *
 * @param problem - The error, or the warning.
 * @param sourceFile - The file declaring the component.
 * @returns The message, followed by the place.
 */
function describeProblem({ message, span }: WebComponentError, sourceFile: SourceFile): string {
  const { line, character } = sourceFile.getLineAndCharacterOfPosition(span.start);
  return `${message} - ${sourceFile.fileName}:${line + 1}:${character + 1}`;
}

/**
 * Gives the classes of the directives a TypeScript file declares, in the code the dev server serves, the path of their
 * file (see `injectDevSource`): the server rendering of the dev server evaluates the file again when it changes, and the
 * class it creates then replaces the one registered with its selector, as the ones of the components do, instead of
 * leaving the selector to the class of the module evaluated before, which reads the modules evaluated before. A build
 * marks nothing.
 *
 * @param state - The shared plugin state.
 * @param code - The code of the file, transpiled by Babel.
 * @param path - The path of the file.
 * @param tsSource - The source of the file, when already read.
 * @returns The code, the classes of its directives marked, with its map; `null`, which leaves the code and its map to Vite
 *   (a code given back with no map would lose it), when it declares none, or when they cannot be marked, which is logged.
 */
async function markDirectives(state: XaendarPluginState, code: string, path: string, tsSource?: SourceFile): Promise<{ code: string, map: ReturnType<MagicString['generateMap']> } | null> {
  if (state.isBuild || !TS_FILE_RE.test(path) || !code.includes('Directive')) {
    return null;
  }

  try {
    tsSource ??= createSourceFile(path, await readFile(path, 'utf8'), ScriptTarget.Latest, true);
    if (!getDirectiveDeclarations(tsSource).length) {
      return null;
    }

    const magicString = new MagicString(code);
    injectDirectiveDevSources(magicString, createSourceFile(path, code, ScriptTarget.Latest, true, ScriptKind.JS), tsSource, path);
    return {
      code: magicString.toString(),
      map: magicString.generateMap({ source: path, includeContent: true, hires: true })
    };
  } catch (err) {
    state.logError(err, `Failed to mark the directives of ${path}`);
    return null;
  }
}

/**
 * Gives the class of each directive a file declares the path of its file (see `injectDevSource`).
 *
 * @param magicString - The `MagicString` wrapping the code of the file, transpiled by Babel.
 * @param jsSourceFile - The code of the file, transpiled by Babel.
 * @param tsSource - The source of the file, declaring the directives.
 * @param path - The path of the file.
 * @throws When the class of a directive, or the static block applying its decorators, is not in the transpiled code.
 */
function injectDirectiveDevSources(magicString: MagicString, jsSourceFile: SourceFile, tsSource: SourceFile, path: string): void {
  const declarations = getDirectiveDeclarations(tsSource);
  for (let i = 0; i < declarations.length; i++) {
    injectDevSource(magicString, jsSourceFile, declarations[i].klass.name.text, path);
  }
}

/**
 * Moves the decorators of a class declared after its `export` (`export @Foo class X {}`, `export default @Foo class`)
 * before it (`@Foo\nexport class X {}`). Reads the declarations of the module, never its text: a string or a comment
 * holding such words stays as written. Edits the shared `MagicString` at offsets of the code it wraps, so that the
 * line inserted is reflected in the source map instead of shifting every following line.
 *
 * @param s - The `MagicString` wrapping the whole component file.
 * @param jsSourceFile - The code of the file, transpiled by Babel, which `s` wraps.
 */
function fixDecoratorExport(s: MagicString, jsSourceFile: SourceFile): void {
  const statements = jsSourceFile.statements;
  for (let i = 0; i < statements.length; i++) {
    const statement = statements[i];
    const modifiers = isClassDeclaration(statement) ? statement.modifiers : undefined;
    if (modifiers?.[0].kind !== SyntaxKind.ExportKeyword) {
      continue;
    }

    const first = modifiers[1]?.kind === SyntaxKind.DefaultKeyword ? 2 : 1;
    let last = first;
    while (last < modifiers.length && isDecorator(modifiers[last])) {
      last++;
    }

    if (last > first) {
      // JavaScript has no other modifier: the `class` keyword follows the decorators
      const classStart = statement.getChildren(jsSourceFile).find(child => child.kind === SyntaxKind.ClassKeyword)!.getStart(jsSourceFile);
      s.remove(modifiers[0].getStart(jsSourceFile), modifiers[first].getStart(jsSourceFile));
      s.remove(modifiers[last - 1].end, classStart);
      s.prependRight(classStart, first === 2 ? '\nexport default ' : '\nexport ');
    }
  }
}

/**
 * Gives the path the id of the module of a template or of a stylesheet holds. In a build it starts from the root of Vite:
 * the bundler writes the ids in the comments of its files, which would hold the folder of the build, and change their
 * content and their names with it. The dev server keeps it absolute: the browser asks for the module by its id.
 *
 * @param state - The shared plugin state.
 * @param path - The absolute path of the file.
 * @returns The path, which the `resolveId` and `load` hooks resolve against the root.
 */
function toModulePath(state: XaendarPluginState, path: string): string {
  return state.isBuild ? relative(state.root, path) : path;
}

/**
 * Lets the `load` hook of the dev server read the template or a stylesheet of a component.
 *
 * @param state - The shared plugin state.
 * @param path - The path of the file.
 */
function allowModuleFile(state: XaendarPluginState, path: string): void {
  if (!state.isBuild) {
    (state.moduleFiles ??= new Set()).add(path);
  }
}
