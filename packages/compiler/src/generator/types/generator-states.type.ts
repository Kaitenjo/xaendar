import { ASTNodeType } from '../../parser/types/node.enum'
import type { ClientNode } from '../../parser/types/nodes/client-node.type'
import type { AwaitNode } from '../../parser/types/nodes/await-node.type'
import type { DeferNode } from '../../parser/types/nodes/defer-node.type'
import { ElementNode } from '../../parser/types/nodes/element-node.type'
import { ForNode } from '../../parser/types/nodes/for-node.type'
import type { HydrateNode } from '../../parser/types/nodes/hydrate-node.type'
import { IfNode } from '../../parser/types/nodes/if-node.type'
import { ImportNode } from '../../parser/types/nodes/import-node.type'
import { InterpolationNode } from '../../parser/types/nodes/interpolation-node.type'
import type { LetNode } from '../../parser/types/nodes/let-node.type'
import type { RenderNode } from '../../parser/types/nodes/render-node.type'
import { SwitchNode } from '../../parser/types/nodes/switch-node.type'
import type { TemplateNode } from '../../parser/types/nodes/template-node.type'
import { TextNode } from '../../parser/types/nodes/text-node.type'
import type { TryNode } from '../../parser/types/nodes/try-node.type'
import { GeneratorTransitionFunction } from './generator-transition-function.type'
import type { OmittedKeys } from './omitted-keys.type'

/**
 * Maps each supported AST node type to its generator transition function.
 * 
 * This structure allows the generator to dynamically select the appropriate
 * generation logic based on the current node type.
 * 
 * Each entry binds a concrete AST node type to a transition function that
 * emits the output fragments for that node.
 */
export type GeneratorStates = {
  [ASTNodeType.Text]: GeneratorTransitionFunction<TextNode | InterpolationNode>,
  [ASTNodeType.Interpolation]: GeneratorTransitionFunction<TextNode | InterpolationNode>
  [ASTNodeType.Element]: GeneratorTransitionFunction<ElementNode>,
  [ASTNodeType.If]: GeneratorTransitionFunction<IfNode>,
  [ASTNodeType.For]: GeneratorTransitionFunction<ForNode>,
  [ASTNodeType.Switch]: GeneratorTransitionFunction<SwitchNode>
  [ASTNodeType.Hydrate]: GeneratorTransitionFunction<HydrateNode>,
  [ASTNodeType.Client]: GeneratorTransitionFunction<ClientNode>,
  [ASTNodeType.Try]: GeneratorTransitionFunction<TryNode>,
  [ASTNodeType.Defer]: GeneratorTransitionFunction<DeferNode>,
  [ASTNodeType.Await]: GeneratorTransitionFunction<AwaitNode>,
  [ASTNodeType.Import]: GeneratorTransitionFunction<ImportNode>,
  [ASTNodeType.Template]: GeneratorTransitionFunction<TemplateNode>,
  [ASTNodeType.Render]: GeneratorTransitionFunction<RenderNode>,
  [ASTNodeType.Let]: GeneratorTransitionFunction<LetNode>
} & 
{ 
  [K in OmittedKeys]?: undefined 
}