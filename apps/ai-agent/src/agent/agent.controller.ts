import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { StateGraphOrchestrator } from '../graph/state-graph';
import { PromptTemplateService } from '../prompt/prompt-template.service';
import { AgentContext, ChatMessage, SseEvent } from '../contracts/types';

export class ChatDto {
  message: string;
  sessionId?: string;
  tenantId?: string;
  userId?: string;
  history?: ChatMessage[];
  traceId?: string;
  scene?: string;
}

@Controller('agent')
export class AgentController {
  constructor(
    private readonly orchestrator: StateGraphOrchestrator,
    private readonly config: ConfigService,
    private readonly prompts: PromptTemplateService,
  ) {}

  private assertToken(token?: string): void {
    const expected = this.config.get<string>('ai.internalToken');
    if (!token || token !== expected) {
      throw new UnauthorizedException('内部令牌校验失败');
    }
  }

  /** 同步对话 */
  @Post('chat')
  @HttpCode(200)
  async chat(
    @Headers('x-internal-token') token: string,
    @Body() dto: ChatDto,
    @Headers('x-trace-id') traceId?: string,
  ) {
    this.assertToken(token);
    dto.traceId = traceId || dto.traceId;
    dto.scene = dto.scene ?? this.resolveScene(dto.message);
    const ctx = this.buildContext(dto);
    const messages = this.buildMessages(dto);
    return this.orchestrator.run(messages, ctx);
  }

  /** SSE 流式对话（文档 10.3） */
  @Post('chat/stream')
  async chatStream(
    @Headers('x-internal-token') token: string,
    @Body() dto: ChatDto,
    @Res() res: Response,
    @Headers('x-trace-id') traceId?: string,
  ) {
    this.assertToken(token);
    dto.traceId = traceId || dto.traceId;
    dto.scene = dto.scene ?? this.resolveScene(dto.message);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const ctx = this.buildContext(dto);
    const messages = this.buildMessages(dto);

    try {
      const run = await this.orchestrator.run(messages, ctx, (event: SseEvent) => {
        res.write(`event: ${event.type}\n`);
        res.write(`data: ${JSON.stringify(event.data)}\n\n`);
      });
      res.write(`event: final\n`);
      res.write(
        `data: ${JSON.stringify({
          finalMessage: run.finalMessage,
          proposals: run.proposals,
          tokens: run.tokens,
          costMicro: run.costMicro,
          model: run.model,
          scene: run.scene,
          traceId: ctx.traceId,
          latencyMs: run.latencyMs,
        })}\n\n`,
      );
    } catch (e) {
      res.write(`event: error\n`);
      res.write(
        `data: ${JSON.stringify({ message: (e as Error).message })}\n\n`,
      );
    } finally {
      res.end();
    }
  }

  /** 工具清单 */
  @Get('tools')
  async tools(@Headers('x-internal-token') token: string) {
    this.assertToken(token);
    return {
      note: '读工具与写提案工具严格分离，写工具只生成提案',
    };
  }

  private buildContext(dto: ChatDto): AgentContext {
    return {
      tenantId: dto.tenantId ?? '',
      userId: dto.userId ?? '',
      sessionId: dto.sessionId ?? `sess_${Date.now().toString(36)}`,
      traceId: dto.traceId,
      scene: dto.scene ?? 'PRODUCT',
    };
  }

  private resolveScene(message: string): string {
    if (/(退款|退货)/.test(message)) return 'REFUND';
    if (/(订单|物流)/.test(message)) return 'ORDER';
    if (/(知识|政策|FAQ)/i.test(message)) return 'RAG';
    return 'PRODUCT';
  }

  /** 按场景加载 Prompt 模板，再拼接历史与当前输入 */
  private buildMessages(dto: ChatDto): ChatMessage[] {
    const scene = dto.scene ?? 'PRODUCT';
    return [
      ...this.prompts.render(scene, {
        tenantId: dto.tenantId ?? '',
        userId: dto.userId ?? '',
        sessionId: dto.sessionId ?? '',
      }),
      ...(dto.history ?? []),
      { role: 'user', content: dto.message },
    ];
  }
}
