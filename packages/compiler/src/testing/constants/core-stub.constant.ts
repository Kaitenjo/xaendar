/**
 * The stand-in of `@xaendar/core` in the projects of `checkWith`: the types and the decorators a directive and a component
 * are declared with, so that the package of an extension is specified without the runtime.
 */
export const CORE_STUB = `
export type InputSignal<T, Incoming = T> = (() => T) & { readonly incoming?: Incoming };
export type Output<T = void> = { dispatch(value: T): void };
export type ModelSignal<T> = (() => T) & { set(value: T): void };
type Decorator = (...args: any[]) => any;
export declare function WebComponent(options: object): Decorator;
export declare function Directive(options: object): Decorator;
export declare const Property: ((...args: any[]) => Decorator) & { required: (...args: any[]) => Decorator };
export declare const Attribute: ((...args: any[]) => Decorator) & { required: (...args: any[]) => Decorator };
export declare const Model: ((...args: any[]) => Decorator) & { required: (...args: any[]) => Decorator };
export declare function Event(...args: any[]): Decorator;
export declare class CustomElement extends HTMLElement {}
export declare class BaseDirective<T extends Element = HTMLElement> { readonly host: T; }
export type ScopeOptions = { readonly elements?: Readonly<Record<string, unknown>>, readonly directives?: Readonly<Record<string, unknown>> };
export declare function createScope(name: string, options: ScopeOptions): unknown;
`;
