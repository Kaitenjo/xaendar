import type { Expression } from 'typescript';
import type { Span } from '../../../types/span.type';
import type { ASTNodeWithSpan } from '../ast-node-with-span.type';
import type { ASTNode } from '../ast.type';
import { ASTNodeType } from '../node.enum';
import type { ErrorNode } from './error-node.type';
import type { LoadingNode } from './loading-node.type';

/**
 * An `@await` block, e.g. `@await (user, posts) { … } @loading { … } @error (error) { … }`: its content renders once
 * every resource it lists holds a value, its `@loading` while one loads, its `@error` when one is in error, each one
 * optional and declared once, in any order.
 */
export type AwaitNode = ASTNodeWithSpan<{
  type: ASTNodeType.Await;
  /**
   * The expressions giving the resources, in order.
   */
  resources: Expression[];
  /**
   * Where each expression is written in the template.
   */
  resourceSpans: Span[];
  children: ASTNode[];
  /**
   * What renders while a resource loads, never with parameters.
   */
  loading: LoadingNode | null;
  /**
   * What renders when a resource is in error, with the name of the error, if any.
   */
  error: ErrorNode | null;
}>
