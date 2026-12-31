import { type ComponentMetadata, loadCompilerExtensions } from '@xaendar/compiler';
import { toModelName } from '@xaendar/internals';
import { loadTsConfig } from '@xaendar/language-core';
import { createCompilerHost, createProgram, type LiteralType, type Program, SignatureKind, type SourceFile, sys, type Type, type TypeChecker, TypeFlags, type TypeReference } from 'typescript';
import type { ComponentDescriberOptions } from '../../types/component-describer-options.type';
import type { ComponentDescription } from '../../types/component-description.type';
import type { ComponentInputDescription } from '../../types/component-input-description.type';
import type { ElementSource } from '../../types/element-source.type';
import { resolvePosixPath } from '../../utils/path/path.utils';
import { resolveWorkspaceLibraries } from '../../utils/workspace-libraries/workspace-libraries.utils';
import { extractDeclarations } from '../library-analysis/library-analysis.utils';
import { describeElement, findAccessor, findValueType, toElementSource } from '../library-custom-elements/library-custom-elements.utils';

/**
 * Creates what describes the components of a project, and of the libraries of its workspace, from their sources: their inputs, events, slots,
 * parts, custom properties of CSS and methods, with their types and the texts of their JSDoc. For the tools showing the
 * components of a project at work, which has no Custom Elements Manifest: only the build of a library writes one.
 *
 * Calling it again reads only the files changed since, so a dev server can do it on every change.
 *
 * @param options - The folder of the project, its libraries and its compiler extensions.
 * @returns What describes the components, by selector. A module that cannot be read, which the plugin reports, is left out.
 */
export function createComponentDescriber({ dir = process.cwd(), libraries, compilerExtensions }: ComponentDescriberOptions = {}): () => Promise<Record<string, ComponentDescription>> {
  const base = resolvePosixPath(dir, '.');
  const entries = resolveWorkspaceLibraries(libraries, dir)?.map(library => library.entry) ?? [];
  const files = new Map<string, { readonly time: number | undefined, readonly file: SourceFile | undefined }>();
  let program: Program | undefined;
  return async () => {
    const { options, fileNames } = loadTsConfig(dir);
    const { registry } = await loadCompilerExtensions(dir, { compilerExtensions, configDir: dir });
    const host = createCompilerHost(options, true);
    const { getSourceFile } = host;
    // TypeScript reads again only the files whose object changed
    host.getSourceFile = (fileName, ...rest) => {
      const time = sys.getModifiedTime!(fileName)?.getTime();
      let entry = files.get(fileName);
      if (!entry || entry.time !== time) {
        entry = { time, file: getSourceFile(fileName, ...rest) };
        files.set(fileName, entry);
      }

      return entry.file;
    };
    program = createProgram(fileNames.concat(entries), options, host, program);
    const current = program;
    const descriptions: Record<string, ComponentDescription> = {};
    const sources = current.getSourceFiles();
    for (let i = 0; i < sources.length; i++) {
      const { fileName, isDeclarationFile } = sources[i];
      const declared = isDeclarationFile || current.isSourceFileFromExternalLibrary(sources[i]) ? undefined : await extractDeclarations(current, fileName).catch(() => undefined);
      for (const metadata of declared?.values() ?? []) {
        if (metadata.type === 'component') {
          const component = metadata as ComponentMetadata;
          const source = toElementSource(fileName, component.className, base, current);
          const { name, description, deprecated, members, events, slots, cssParts, cssProperties } = describeElement(component, source, registry);
          descriptions[component.selector] = {
            name,
            description,
            deprecated,
            inputs: describeInputs(component, source, members),
            methods: members?.filter(member => member.kind === 'method') ?? [],
            events,
            slots,
            cssParts,
            cssProperties
          };
        }
      }
    }

    return descriptions;
  };
}

/**
 * Describes the inputs of a component by the names the templates bind them with, the aliases included.
 *
 * @param metadata - The metadata of the component.
 * @param source - Its class.
 * @param members - Its members, as the manifest describes them.
 * @returns The inputs.
 */
function describeInputs({ properties, events }: ComponentMetadata, source: ElementSource, members: ReturnType<typeof describeElement>['members']): ComponentInputDescription[] {
  const { checker } = source;
  const models = new Map(Array.from(events.keys(), event => [toModelName(event), event]));
  return Array.from(properties, ([name, input]) => {
    const { name: property, exposed, required } = input;
    const symbol = findAccessor(property, input, source);
    const type = symbol && findValueType(checker.getTypeOfSymbol(symbol), checker, 'InputSignal', 'ModelSignal');
    const field = members!.find(member => member.kind === 'field' && member.name === (exposed ? name : property))!;
    const { type: written, description, deprecated, default: value } = field as Extract<typeof field, { kind: 'field' }>;
    return {
      name,
      description,
      deprecated,
      type: written?.text,
      ...(type ? describeValues(type, checker) : { kind: 'object' }),
      default: value,
      required: required || undefined,
      model: models.get(name)
    };
  });
}

/**
 * Tells the kind of the values of a type, the one of the elements of an array, and the values themselves for a union of literals.
 *
 * @param type - The type.
 * @param checker - The type checker of the project.
 * @returns The kinds and the values.
 */
function describeValues(type: Type, checker: TypeChecker): Pick<ComponentInputDescription, 'kind' | 'elementKind' | 'options'> {
  const present = checker.getNonNullableType(type);
  const { flags } = present;
  if (flags & TypeFlags.BooleanLike) {
    return { kind: 'boolean' };
  }

  const members = present.isUnion() ? present.types : [present];
  if (members.every(member => member.flags & (TypeFlags.StringLiteral | TypeFlags.NumberLiteral | TypeFlags.BooleanLiteral))) {
    return { kind: 'enum', options: members.map(member => member.flags & TypeFlags.BooleanLiteral ? checker.typeToString(member) === 'true' : (member as LiteralType).value as number | string) };
  }

  if (isText(present, checker)) {
    return { kind: 'string' };
  }

  if (flags & TypeFlags.NumberLike) {
    return { kind: 'number' };
  }

  if (present.symbol?.name === 'Date') {
    return { kind: 'date' };
  }

  // Not `isArrayLikeType`, which `any` satisfies too
  if (members.every(member => checker.isArrayType(member) || checker.isTupleType(member))) {
    const elements = members.flatMap(member => checker.getTypeArguments(member as TypeReference));
    return { kind: 'array', ...(elements.every(element => isText(element, checker)) && { elementKind: 'string' }) };
  }

  return { kind: checker.getSignaturesOfType(present, SignatureKind.Call).length ? 'function' : 'object' };
}

/**
 * Tells whether a type holds text only, `null` and `undefined` aside: also literals, and text told apart by its type
 * (`string & { brand: 'id' }`, the `string & {}` of a union suggesting some values).
 *
 * @param type - The type.
 * @param checker - The type checker of the project.
 * @returns Whether all its values are strings.
 */
function isText(type: Type, checker: TypeChecker): boolean {
  const present = checker.getNonNullableType(type);
  return !(present.flags & (TypeFlags.Any | TypeFlags.Never)) && checker.isTypeAssignableTo(present, checker.getStringType());
}
