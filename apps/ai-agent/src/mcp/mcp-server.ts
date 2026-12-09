import {
  Controller,
  Get,
  Headers,
  Post,
  Body,
  HttpCode,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ToolRegistry } from '../tools/tool-registry';
import { EcommerceTools } from '../tools/ecommerce-tools';
import { AgentContext } from '../contracts/types';

/**
 * 受控 MCP Server（文档 10.4 / 10.6）。
 * 强制内部令牌校验；工具经注册层暴露，读写严格分离。
 * 采用 JSON-RPC 风格接口，兼容 MCP 的 tools/list 与 tools/call 语义。
 */
@Controller('mcp')
export class McpServerController {
  constructor(
    private readonly registry: ToolRegistry,
    private readonly tools: EcommerceTools,
    private readonly config: ConfigService,
  ) {}

  private assertToken(token?: string): void {
    const expected = this.config.get<string>('ai.internalToken');
    if (!token || token !== expected) {
      throw new UnauthorizedException('MCP 内部令牌校验失败');
    }
  }

  /** MCP 初始化握手 */
  @Post('initialize')
  @HttpCode(200)
  async initialize(@Headers('x-internal-token') token: string) {
    this.assertToken(token);
    return {
      protocolVersion: '2024-11-05',
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'ecommerce-agent-mcp', version: '1.0.0' },
    };
  }

  /** tools/list：列出可用工具（带 kind 标记） */
  @Post('tools/list')
  @HttpCode(200)
  async listTools(@Headers('x-internal-token') token: string) {
    this.assertToken(token);
    const tools = this.registry.list().map((t) => ({
      name: t.name,
      description: t.description,
      kind: t.kind,
      inputSchema: t.parameters,
    }));
    return { tools };
  }

  /** tools/call：调用工具 */
  @Post('tools/call')
  @HttpCode(200)
  async callTool(
    @Headers('x-internal-token') token: string,
    @Body() body: { name: string; arguments?: Record<string, any>; context?: AgentContext },
  ) {
    this.assertToken(token);
    const ctx: AgentContext = body.context ?? {
      tenantId: '',
      userId: '',
      sessionId: '',
    };
    const result = await this.tools.invoke(body.name, body.arguments ?? {}, ctx);
    return {
      isError: !result.ok,
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            result.proposal
              ? { proposal: result.proposal }
              : result.ok
                ? result.data
                : { error: result.error },
            null,
            2,
          ),
        },
      ],
    };
  }

  /** 健康检查 */
  @Get('health')
  health() {
    return {
      status: 'ok',
      toolCount: this.registry.list().length,
      readTools: this.registry.list('READ').length,
      writeProposalTools: this.registry.list('WRITE_PROPOSAL').length,
    };
  }
}
