import { build as buildWithEsbuild } from 'esbuild';
import { resolve } from 'node:path';
import { build, type Rolldown } from 'vite';
import { describe, expect, it } from 'vitest';

/**
 * What the runtime keeps only to hydrate: the adoption of the nodes of the server, the triggers of the hydration and the
 * parsing of the state the server transferred.
 */
const HYDRATION_CODE = ['ClaimNodes', 'claimShadowRoot', 'deferElementHydration', '_parseState'];

/**
 * What the runtime keeps only for the classes, the style and the parts a class binds on its host with `@HostAttribute`,
 * and for the listeners of `@HostListener`.
 */
const HOST_STYLING_AND_LISTENERS_CODE = ['_bindHostStyling', 'HostStylingRun', '_bindHostListeners', 'HostListenerRun', 'SharedHostListener'];

/**
 * What the runtime keeps only for the elements of a template applying structural directives, or holding a ref, content
 * templates, shared attributes or the static content of a `<template>`.
 */
const BOUND_ELEMENT_CODE = ['_renderStructuralElement', 'prepareElement', '_setContentTemplates', '_prepareAttributes', 'toTrustedHtml'];

/**
 * What the runtime keeps only to create components in code, with `createComponent`.
 */
const CREATE_COMPONENT_CODE = ['_createComponent', 'collectBindings', 'REQUIRED_INPUTS_BINDER'];

/**
 * What an application bundles only by importing what declares it: the classes, the decorators and the state of the
 * runtime, kept by any top-level call the bundler cannot tell free of side effects.
 */
const MODULE_CODE = ['CustomElement', 'CustomDirective', 'StructuralDirective', 'QUERY_PROTOTYPE', 'MODEL_PROTOTYPE', 'COMPUTED_PROTOTYPE', 'NO_HOST_DIRECTIVES', 'DISCONNECTED_CONTEXT', 'EMPTY_LAYOUT', 'NO_CONTENT_TEMPLATES'];

/**
 * What the runtime keeps only for the host directives and their native form callbacks, which the plugin of the build installs in
 * the modules of the components declaring some.
 */
const HOST_DIRECTIVE_CODE = ['_createHostDirectives', 'HostDirectiveMap', '_applyHostCallbacks', 'FORM_CALLBACKS'];

/**
 * What the runtime keeps only for the inputs reflected on their host and written by attributes, which come with
 * `@Reflected` and `@Attribute`: the host attributes, their URL checks and the observation of the attributes.
 */
const REFLECTED_ATTRIBUTE_CODE = ['applyHostAttribute', 'checkHostUrl', 'describeUnsafeAttribute', 'onAttributeChanged', 'FRAMEWORK_CALLBACKS'];

/**
 * What the runtime keeps only for the templates binding a URL, whose descriptor gives the check (`url: _checkUrl`), and
 * for the elements merging their attributes or their styling with other sources, prepared by `_renderBoundElement` or
 * once a class declares host attributes.
 */
const URL_AND_SHARED_CODE = ['isUntrustedResourceUrl', 'holdsUnsafeUrl', 'getAttributeState', 'keepTemplateValue', 'hostStylingFlags'];

/**
 * What the runtime keeps only for the elements whose `class`, `style` or `part` another source may write, which the
 * compiler renders through `_renderBoundElement` or `_renderStructuralElement`, and for the templates binding a style
 * string, whose descriptor gives the parser (`parse: _parseStyle`).
 */
const STYLING_MERGE_CODE = ['sharesNewKey', 'setTemplateStyling', 'insertEntry', 'parseStyleDeclarations'];

/**
 * What the runtime keeps only for some of the forms of `Query`: the queries by selector, component or directive, the
 * ones of every element, the ones of the content passed to the component and the ones of the templates among it.
 */
const QUERY_FORMS_CODE = ['function toMatcher', 'function defineQueryAll', 'function defineContentQuery', 'updateChildrenQueries', 'updateDescendantsQueries', 'function queryContentTemplate'];

/**
 * What the runtime keeps only for the resources, which `resource` of `@xaendar/reactivity` creates.
 */
const RESOURCE_CODE = ['RESOURCE_PROTOTYPE', 'ResourceNode', 'STANDALONE'];

/**
 * What the runtime keeps only for the `@await` blocks.
 */
const AWAIT_CODE = ['_runAwait', 'rankOf', 'takeFailure'];

/**
 * What the runtime keeps only to let the elements registered with `onLeave` wait before leaving the DOM.
 */
const LEAVE_CODE = ['registerLeave', 'startLeaving', 'finishLeaving', 'wakeQueries', 'leavingScopes'];

/**
 * What the runtime keeps only for the elements a directive places elsewhere in the DOM, as `@@portal` does.
 */
const PLACED_NODES_CODE = ['placedNodes'];

/**
 * What the runtime keeps only to render the content of a `@try`, collecting its scopes and catching the errors of its
 * components.
 */
const TRY_CODE = ['TryScope = class', 'createScopedElement', 'takeConstructorError', 'constructorError', 'no error'];

/**
 * The explanations of the errors a build for development throws, which one for production replaces with a short message,
 * or leaves out with the check of a mistake of the code.
 */
const DEV_MESSAGES = ['a customized built-in element cannot be', 'a clone would hold a copy', 'only a templateUrl gives it', 'its rows keep changing its items', 'the content of each branch changes', 'changes the resources selecting', 'an iterable (a Map, a Set', 'which runs again once it is inserted again', 'bound as an attribute', 'which another member binds already', 'is not a unit of CSS', 'the classes, the style and the parts are not', 'a structural directive holds no element', 'cannot expose', 'declares the host directive', 'which is not a custom directive', 'nothing installed what applies them', 'is not a modifier of the key event', 'names no event', 'virtualKeyboardPolicy'];

/**
 * What only `@xaendar/core/testing` holds: the fixtures, the waiting for the work scheduled, the keyboard, focus and
 * input helpers, with the tab order they read, the fake `ElementInternals`, and the lookup of the directives applied to
 * an element, written so that `_getDirective` of the registry and the `getDirectives` of the queries, which core holds,
 * do not match it.
 */
const TESTING_CODE = ['destroyFixtures', 'whenStable', 'resourceRunsEnded', 'ComponentFixture', 'typeText', 'clearText', 'selectOption', 'setChecked', 'keyInitOf', 'dispatchKeyboardEvent', 'warnWithoutDocumentFocus', 'collectTabbables', 'isFocusable', 'installFakeElementInternals', 'new FakeInternals(', 'function getDirective(', 'getDirectives(element, Directive)'];

/**
 * Bundles the given exports of core as the plugin of `@xaendar/build-tools` bundles an application, with the flag of
 * the hydration defined as given, and the one of the development when given, without comments, which may name what the
 * code left out. The exports are the ones of the main entry point, or of the one given (`testing/index.ts` for
 * `@xaendar/core/testing`); `['*']` exports all of them.
 */
async function bundle(exports: string[], hydration = false, dev?: boolean, file = 'public-api.ts'): Promise<string> {
  const entry = resolve(import.meta.dirname, file).replaceAll('\\', '/');
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    define: dev === undefined ? { __XAENDAR_HYDRATION__: String(hydration) } : { __XAENDAR_HYDRATION__: String(hydration), __XAENDAR_DEV__: String(dev) },
    resolve: { tsconfigPaths: true },
    plugins: [{
      name: 'entry',
      resolveId: id => id === 'entry' ? '\0entry' : null,
      load: id => id === '\0entry' ? `export ${exports[0] === '*' ? '*' : `{ ${exports.join(', ')} }`} from '${entry}';` : null
    }],
    build: { write: false, minify: false, rolldownOptions: { input: 'entry', preserveEntrySignatures: 'strict', output: { comments: false } } }
  }) as Rolldown.RolldownOutput;
  return output.output.map(chunk => chunk.type === 'chunk' ? chunk.code : '').join('');
}

/**
 * Tells which of the given names a bundle holds.
 */
function found(code: string, names: string[]): string[] {
  return names.filter(name => code.includes(name));
}

describe('the bundle of @xaendar/core', () => {
  it('holds none of the helpers of @xaendar/core/testing, which only the tests import', async () => {
    expect(found(await bundle(['*'], true, true), TESTING_CODE)).toEqual([]);
    expect(found(await bundle(['*'], true, true, 'testing/index.ts'), TESTING_CODE)).toEqual(TESTING_CODE);
  });

  it('holds nothing of the devtools in a build for production', async () => {
    const code = ['DEVTOOLS', 'registerQuery', 'getSignalKind', 'getEffects'];
    expect(found(await bundle(['*'], true, false), code)).toEqual([]);
    expect(found(await bundle(['*'], true, true), code)).toEqual(['DEVTOOLS', 'registerQuery']);
    expect(found(await bundle(['*'], true, true, 'devtools/index.ts'), code)).toEqual(['DEVTOOLS', 'getSignalKind', 'getEffects']);
  });

  it('leaves the checks of the code and the explanations of the errors out of a build for production', async () => {
    const exports = ['CustomDirective', 'WebComponent', 'HostAttribute', 'HostListener', 'Attribute', 'Reflected', 'createComponent', '_await', '_for', '_if', '_setProperty'];
    expect(found(await bundle(exports, false, true), DEV_MESSAGES)).toEqual(DEV_MESSAGES);
    expect(found(await bundle(exports, false, false), DEV_MESSAGES)).toEqual([]);
  });

  it('leaves out every module of an application using none of it', async () => {
    expect(found(await bundle(['_DEV_MODE']), MODULE_CODE)).toEqual([]);
    expect(found(await bundle(['Query', 'Model']), ['QUERY_PROTOTYPE', 'MODEL_PROTOTYPE', 'COMPUTED_PROTOTYPE'])).toEqual(['QUERY_PROTOTYPE', 'MODEL_PROTOTYPE']);
  });

  it('leaves the inputs, the models and the queries out of a bundle of esbuild using none', async () => {
    const { outputFiles } = await buildWithEsbuild({
      stdin: { contents: `export { _DEV_MODE } from './public-api';`, resolveDir: import.meta.dirname },
      bundle: true,
      format: 'esm',
      write: false
    });
    expect(found(outputFiles[0].text, ['INPUT_PROTOTYPE', 'QUERY_PROTOTYPE', 'MODEL_PROTOTYPE', 'SIGNAL_PROTOTYPE', 'RESOURCE_PROTOTYPE'])).toEqual([]);
  });

  it('leaves the other forms of Query out of an application using one, through its own export', async () => {
    const exports = ['CustomElement', 'WebComponent'];
    expect(found(await bundle(exports.concat('_QueryRef', '_QueryRefRequired', '_QueryRefAll')), QUERY_FORMS_CODE)).toEqual([]);
    expect(found(await bundle(exports.concat('_Query', '_QueryRequired')), QUERY_FORMS_CODE)).toEqual(['function toMatcher']);
    expect(found(await bundle(exports.concat('_QueryContentTemplate')), QUERY_FORMS_CODE)).toEqual(['function queryContentTemplate']);
    expect(found(await bundle(exports.concat('Query')), QUERY_FORMS_CODE)).toEqual(QUERY_FORMS_CODE);
  });

  it('leaves the resources out of an application not creating any', async () => {
    expect(found(await bundle(['signal', 'computed', 'effect', 'untracked'], false, undefined, '../../reactivity/src/public-api.ts'), RESOURCE_CODE)).toEqual([]);
    expect(found(await bundle(['CustomElement', 'CustomDirective', 'WebComponent', 'Property', 'createComponent']), RESOURCE_CODE)).toEqual([]);
    expect(found(await bundle(['resource'], false, undefined, '../../reactivity/src/public-api.ts'), RESOURCE_CODE)).toEqual(RESOURCE_CODE);
  });

  it('leaves the @await blocks out of an application declaring none, and the resources out of the blocks', async () => {
    expect(found(await bundle(['_if', '_switch', '_for', '_try', '_defer', '_serveResource']), AWAIT_CODE)).toEqual([]);
    const code = await bundle(['_await']);
    expect(found(code, AWAIT_CODE)).toEqual(AWAIT_CODE);
    expect(found(code, RESOURCE_CODE)).toEqual([]);
  });

  it('leaves the values the server loaded for the resources out of an application not rendered on the server, and their server rendering out of every browser', async () => {
    const code = ['function adoptResource', 'waitForEntry', 'xaendar.resource', '_serveResource', '_transferResource'];
    expect(found(await bundle(['CustomElement'], true), code)).toEqual(['function adoptResource', 'waitForEntry', 'xaendar.resource']);
    expect(found(await bundle(['CustomElement']), code)).toEqual([]);
  });

  it('leaves the hydration out of an application not rendered on the server', async () => {
    const exports = ['CustomElement', 'WebComponent'];
    expect(found(await bundle(exports, true), HYDRATION_CODE)).toEqual(HYDRATION_CODE);
    expect(found(await bundle(exports), HYDRATION_CODE)).toEqual([]);
  });

  it('leaves the triggers and the recording of the events out of an application rendered on the server whose components declare no trigger, and out of the ones not rendered there', async () => {
    const triggers = ['armTriggers', 'recordEvents', 'requestIdleCallback', 'IntersectionObserver'];
    const exports = ['CustomElement', 'WebComponent', 'Property', '_renderPlainElement', '_renderText', '_scope'];
    expect(found(await bundle(exports, true), triggers)).toEqual([]);
    expect(found(await bundle(exports.concat('_enableHydrateTriggers'), true), triggers)).toEqual(triggers);
    expect(found(await bundle(exports.concat('_enableHydrateTriggers')), triggers)).toEqual([]);
    expect(await bundle(exports, true, true)).toContain('nothing installed what waits for it');
    expect(await bundle(exports, true, false)).not.toContain('nothing installed what waits for it');
  });

  it('leaves the bindings of the branches, and what removes the ones the server wrote, out of an application rendered on the server whose tags hold none', async () => {
    const code = ['function bindConditionalBindings', 'function removeServerBranches', 'function removeServerStyling'];
    const exports = ['CustomElement', 'WebComponent', '_if', '_for', '_renderPlainElement', '_renderRefElement', '_renderComponentElement', '_renderText', '_scope'];
    expect(found(await bundle(exports, true), code)).toEqual([]);
    expect(found(await bundle(exports.concat('_renderDirectiveElement'), true), code)).toEqual(code);
    expect(found(await bundle(exports.concat('_renderDirectiveElement')), code)).toEqual(code.slice(0, 1));
  });

  it('leaves the exit of the elements out of an application not calling onLeave, and the elements placed elsewhere out of one placing none', async () => {
    const exports = ['CustomElement', 'CustomDirective', 'WebComponent', 'Directive', 'Query', '_if', '_switch', '_for', '_renderPlainElement', '_renderDirectiveElement', '_renderStructuralElement', '_scope'];
    expect(found(await bundle(exports), LEAVE_CODE.concat(PLACED_NODES_CODE))).toEqual([]);
    expect(found(await bundle(exports.concat('onLeave')), LEAVE_CODE.concat(PLACED_NODES_CODE))).toEqual(LEAVE_CODE);
    expect(found(await bundle(exports.concat('_placeNode')), LEAVE_CODE.concat(PLACED_NODES_CODE))).toEqual(PLACED_NODES_CODE);
  });

  it('leaves what changes inside a @try out of an application declaring none, also when it creates components in code', async () => {
    const exports = ['CustomElement', 'CustomDirective', 'WebComponent', 'createComponent', '_createElement', '_if', '_switch', '_for', '_defer', '_renderPlainElement', '_renderStructuralElement', '_scope'];
    expect(found(await bundle(exports, true), TRY_CODE)).toEqual([]);
    expect(found(await bundle(exports.concat('_try'), true), TRY_CODE)).toEqual(TRY_CODE);
  });

  it('leaves the host styling and the host listeners out of an application not declaring them', async () => {
    expect(found(await bundle(['CustomElement', 'CustomDirective', 'WebComponent', 'Property']), HOST_STYLING_AND_LISTENERS_CODE)).toEqual([]);
    expect(found(await bundle(['CustomElement', 'WebComponent', 'HostAttribute', 'HostListener']), HOST_STYLING_AND_LISTENERS_CODE)).toEqual(HOST_STYLING_AND_LISTENERS_CODE);
  });

  it('leaves the styling, the parser of CSS and the URL checks out of an application whose host attributes need none, through the exports the CLI writes', async () => {
    const styling = HOST_STYLING_AND_LISTENERS_CODE.slice(0, 2).concat('_prepareStyling', 'toCssPropertyName');
    const urls = ['checkHostUrl', 'holdsUnsafeUrl', 'isUntrustedResourceUrl'];
    const names = styling.concat(urls, 'parseStyleDeclarations');
    const exports = ['CustomElement', 'WebComponent', '_renderPlainElement', '_scope'];
    expect(found(await bundle(exports.concat('_HostAttribute')), names)).toEqual([]);
    expect(found(await bundle(exports.concat('_HostUrlAttribute')), names)).toEqual(urls);
    expect(found(await bundle(exports.concat('_HostStyling')), names)).toEqual(styling);
    expect(found(await bundle(exports.concat('_HostStyle')), names)).toEqual(styling.concat('parseStyleDeclarations'));
    expect(found(await bundle(exports.concat('HostAttribute')), names)).toEqual(names);
  });

  it('leaves the reader of the keys and the listeners of the window out of an application listening to the events of its hosts, through the export the CLI writes', async () => {
    const names = ['parseKeyEvent', '_isKey', 'SharedHostListener'];
    const exports = ['CustomElement', 'WebComponent', '_renderPlainElement', '_scope'];
    const code = await bundle(exports.concat('_HostListener'));
    expect(found(code, names)).toEqual([]);
    expect(code).toContain('HostListenerRun');
    expect(found(await bundle(exports.concat('HostListener')), names)).toEqual(names);
  });

  it('leaves the structural directives, the refs, the content templates, the shared attributes and the static content out of an application whose templates hold none', async () => {
    const exports = ['CustomElement', 'WebComponent', 'Property', '_renderPlainElement', '_renderDirectiveElement'];
    expect(found(await bundle(exports), BOUND_ELEMENT_CODE)).toEqual([]);
    expect(found(await bundle(exports.concat('_renderBoundElement', '_renderStructuralElement')), BOUND_ELEMENT_CODE)).toEqual(BOUND_ELEMENT_CODE);
  });

  it('leaves what merges the sources of an element out of an application holding refs and giving attributes and classes to components declaring no host attribute', async () => {
    const exports = ['CustomElement', 'WebComponent', 'Property', '_renderPlainElement', '_renderRefElement', '_renderComponentElement', '_setStyling', '_setReactiveStyling', '_setReactiveProperty'];
    const merge = BOUND_ELEMENT_CODE.concat('getAttributeState', 'keepTemplateValue', 'hostStylingFlags', 'sharesNewKey', 'insertEntry');
    expect(found(await bundle(exports), merge)).toEqual([]);
    expect(found(await bundle(exports.concat('HostAttribute')), ['_prepareAttributes', '_prepareStyling', 'sharesNewKey'])).toEqual(['_prepareAttributes', '_prepareStyling', 'sharesNewKey']);
  });

  it('leaves what prepares the sources of an element out of an application applying to elements with attributes and classes directives declaring no host attribute', async () => {
    const exports = ['CustomElement', 'CustomDirective', 'WebComponent', 'Directive', '_renderPlainElement', '_renderDirectiveElement', '_setStyling', '_setReactiveStyling', '_setReactiveProperty'];
    const merge = BOUND_ELEMENT_CODE.concat('getAttributeState', 'keepTemplateValue', 'hostStylingFlags');
    expect(found(await bundle(exports), merge)).toEqual([]);
    expect(found(await bundle(exports.concat('HostAttribute')), ['_prepareAttributes', '_prepareStyling'])).toEqual(['_prepareAttributes', '_prepareStyling']);
  });

  it('leaves the creation of components in code out of an application not calling createComponent', async () => {
    const exports = ['CustomElement', 'CustomDirective', 'WebComponent', 'Directive', 'Property', '_renderPlainElement', '_renderText', '_scope'];
    expect(found(await bundle(exports), CREATE_COMPONENT_CODE)).toEqual([]);
    expect(found(await bundle(exports.concat('createComponent')), CREATE_COMPONENT_CODE)).toEqual(CREATE_COMPONENT_CODE);
  });

  it('leaves the host directives out of an application whose components declare none, the ones applying directives in their templates included', async () => {
    const exports = ['CustomElement', 'CustomDirective', 'WebComponent', 'Directive', 'Property', 'Model', 'Query', '_renderPlainElement', '_renderDirectiveElement', '_renderText', '_scope', '_setStyling', '_setInput'];
    expect(found(await bundle(exports), HOST_DIRECTIVE_CODE)).toEqual([]);
    expect(found(await bundle(exports.concat('_enableHostDirectives')), HOST_DIRECTIVE_CODE)).toEqual(HOST_DIRECTIVE_CODE);
  });

  it('leaves the host attributes and the attribute inputs out of an application declaring no @Reflected nor @Attribute', async () => {
    const exports = ['CustomElement', 'WebComponent', 'Property', 'Model', '_renderPlainElement', '_renderText', '_scope', '_setInput'];
    expect(found(await bundle(exports), REFLECTED_ATTRIBUTE_CODE)).toEqual([]);
    expect(found(await bundle(exports.concat('Reflected', 'Attribute')), REFLECTED_ATTRIBUTE_CODE)).toEqual(REFLECTED_ATTRIBUTE_CODE);
  });

  it('leaves the URL checks and the merge of the attributes out of an application whose templates bind no URL and share no attribute', async () => {
    const exports = ['CustomElement', 'WebComponent', 'Property', '_renderPlainElement', '_scope', '_setExpressionProperty', '_setReactiveProperty', '_setExpressionAttribute', '_setReactiveAttribute'];
    expect(found(await bundle(exports), URL_AND_SHARED_CODE)).toEqual([]);
    expect(found(await bundle(exports.concat('_checkUrl', '_renderBoundElement')), URL_AND_SHARED_CODE)).toEqual(URL_AND_SHARED_CODE);
  });

  it('leaves the conversion of the values bound to the attributes out of an application whose attributes are all static', async () => {
    const code = ['function _attributeValue', 'ENUMERATED_ATTRIBUTES'];
    const exports = ['CustomElement', 'WebComponent', '_renderPlainElement', '_scope'];
    expect(found(await bundle(exports, true), code)).toEqual([]);
    expect(found(await bundle(exports.concat('_setExpressionAttribute')), code)).toEqual(code);
  });

  it('leaves the reader of the lists of URLs, the check of the origins and the explanations out of an application binding single URLs', async () => {
    const code = ['everySrcsetUrl', 'isUntrustedResourceUrl', 'holdsUnsafeUrl', 'describeProblem', 'describeFix'];
    expect(found(await bundle(['CustomElement', '_checkLinkUrl', '_checkMediaUrl'], false, false), code)).toEqual([]);
  });

  it('leaves the merge of the styling and the parser of the style strings out of an application whose elements no other source writes', async () => {
    const exports = ['CustomElement', 'WebComponent', 'Property', '_renderPlainElement', '_scope', '_setStyling', '_setExpressionStyling', '_setReactiveStyling'];
    expect(found(await bundle(exports), STYLING_MERGE_CODE)).toEqual([]);
    expect(found(await bundle(exports.concat('_renderBoundElement', '_parseStyle')), STYLING_MERGE_CODE)).toEqual(STYLING_MERGE_CODE);
  });

  it('leaves what writes the properties of a style out of an application writing only classes and parts, rendered on the server or not', async () => {
    const code = ['function settleProperties', 'function longhandsOf', 'function stylePriority', 'function styleValue'];
    const exports = ['CustomElement', 'WebComponent', '_renderPlainElement', '_renderBoundElement', '_scope', '_setStyling', '_setExpressionStyling', '_setReactiveStyling'];
    expect(found(await bundle(exports), code)).toEqual([]);
    expect(found(await bundle(exports, true), code)).toEqual([]);
    expect(found(await bundle(exports.concat('_STYLE_PROPERTIES')), code)).toEqual(code);
  });
});
