import { resolve } from 'node:path';
import { createCompilerHost, createProgram, createSourceFile, flattenDiagnosticMessageText, ModuleKind, ModuleResolutionKind, ScriptTarget, type CompilerOptions } from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * The file of a project decorating a class, next to the decorators it imports.
 */
const FIXTURE = `${resolve(import.meta.dirname).replaceAll('\\', '/')}/decorated-class.fixture.ts`;

/**
 * The source of the fixture: a decorator of each kind on a class, one whose type of instances is inferred on a generic
 * class with a member typed by its parameter, then one reading the metadata.
 */
const SOURCE = `import type { AccessorDecorator, ClassDecorator, DecoratorMetadataContext, FieldDecorator, GetterDecorator, MethodDecorator, SetterDecorator } from './index';

type Metadata = { names: string[] };
declare const Registered: ClassDecorator<Volume, object, Metadata>;
declare const Clamped: AccessorDecorator<Volume, number, Metadata>;
declare const Trimmed: FieldDecorator<Volume, string, string, Metadata>;
declare const Rounded: GetterDecorator<Volume, number, Metadata>;
declare const Logged: MethodDecorator<Volume, () => void, Metadata>;
declare const Checked: SetterDecorator<Volume, number, Metadata>;

@Registered
export class Volume {
  @Clamped public accessor level = 5;
  @Trimmed public name = ' main ';
  @Rounded public get size(): number { return 1.5; }
  @Logged public mute(): void { }
  @Checked public set balance(value: number) { }
}

declare function Listed<T extends object>(): ClassDecorator<T>;
@Listed()
export class Table<Row extends object> {
  public sortedBy: keyof Row | null = null;
}

export const names = (context: DecoratorMetadataContext<ClassFieldDecoratorContext, Metadata>) => context.metadata.names;
`;

/**
 * Type-checks the fixture as a project with the given `lib` does.
 *
 * @param lib - The `lib` of its `tsconfig.json`.
 * @returns The errors of the fixture and of the decorators it imports, each with the line it is on.
 */
function check(lib: string[]): string[] {
  const options: CompilerOptions = {
    lib: lib.map(name => `lib.${name.toLowerCase()}.d.ts`),
    module: ModuleKind.ESNext,
    moduleResolution: ModuleResolutionKind.Bundler,
    noEmit: true,
    skipLibCheck: true,
    strict: true,
    target: ScriptTarget.ES2023,
    types: []
  };
  const host = createCompilerHost(options);
  const { getSourceFile, fileExists } = host;
  host.getSourceFile = (fileName, language, ...rest) => fileName === FIXTURE ? createSourceFile(fileName, SOURCE, language) : getSourceFile.call(host, fileName, language, ...rest);
  host.fileExists = fileName => fileName === FIXTURE || fileExists.call(host, fileName);
  const program = createProgram([FIXTURE], options, host);
  return [...program.getOptionsDiagnostics(), ...program.getSyntacticDiagnostics(), ...program.getSemanticDiagnostics()].map(({ file, start, messageText }) =>
    `${file?.text.split('\n')[file.getLineAndCharacterOfPosition(start!).line].trim()}: ${flattenDiagnosticMessageText(messageText, '\n').split('\n')[0]}`);
}

describe('the decorators, whatever the lib of the project', () => {
  it('apply with an older one, where the metadata may be undefined as in the contexts of TypeScript', () => {
    expect(check(['ES2023', 'DOM'])).toEqual(['export const names = (context: DecoratorMetadataContext<ClassFieldDecoratorContext, Metadata>) => context.metadata.names;: \'context.metadata\' is possibly \'undefined\'.']);
  }, 120_000);

  it('apply with ESNext, which gives the metadata to every class', () => {
    expect(check(['ESNext', 'DOM'])).toEqual([]);
  }, 120_000);
});
