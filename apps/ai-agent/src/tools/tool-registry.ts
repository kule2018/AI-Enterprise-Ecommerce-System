import { Injectable, Logger } from '@nestjs/common';
import { ToolDefinition } from '../contracts/types';

/**
 * 工具注册表（文档 10.4）。
 * 落地约束 #6：读工具与写提案工具在注册层严格分离。
 * - READ         : 可直接执行
 * - WRITE_PROPOSAL: 只生成提案，不直接生效
 */
@Injectable()
export class ToolRegistry {
  private readonly logger = new Logger(ToolRegistry.name);
  private readonly tools = new Map<string, ToolDefinition>();

  register(tool: ToolDefinition): void {
    if (this.tools.has(tool.name)) {
      throw new Error(`工具重复注册: ${tool.name}`);
    }
    this.tools.set(tool.name, tool);
  }

  get(name: string): ToolDefinition | undefined {
    return this.tools.get(name);
  }

  list(kind?: 'READ' | 'WRITE_PROPOSAL'): ToolDefinition[] {
    const all = Array.from(this.tools.values());
    return kind ? all.filter((t) => t.kind === kind) : all;
  }

  /** 供 LLM 使用的工具 schema（只暴露读工具 + 写提案工具的声明） */
  toFunctionSchemas(): Array<{
    type: 'function';
    function: { name: string; description: string; parameters: any };
  }> {
    return this.list().map((t) => ({
      type: 'function' as const,
      function: {
        name: t.name,
        description: `${t.description}${
          t.kind === 'WRITE_PROPOSAL'
            ? '（该工具不会直接执行，将生成待用户确认的提案）'
            : ''
        }`,
        parameters: t.parameters,
      },
    }));
  }

  /** 参数校验（JSON Schema 轻量校验） */
  validate(name: string, args: Record<string, any>): { valid: boolean; error?: string } {
    const tool = this.tools.get(name);
    if (!tool) return { valid: false, error: `未知工具: ${name}` };
    const required = tool.parameters.required ?? [];
    for (const field of required) {
      const value = args?.[field];
      if (value === undefined || value === null || value === '') {
        return { valid: false, error: `工具 ${name} 缺少必填参数: ${field}` };
      }
    }
    return { valid: true };
  }
}
