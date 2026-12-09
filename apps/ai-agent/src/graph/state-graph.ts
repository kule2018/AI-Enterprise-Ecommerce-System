import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LlmProvider } from '../llm/llm.provider';
import { EcommerceTools } from '../tools/ecommerce-tools';
import { ToolRegistry } from '../tools/tool-registry';
import {
  AgentContext,
  AgentRun,
  AgentStep,
  ChatMessage,
  SseEvent,
  ToolResult,
} from '../contracts/types';

/**
 * 有界状态图编排（文档 10.6）。
 * 节点：START -> THINK -> TOOL -> OBSERVE -> (LOOP) -> RESPOND -> END
 * 禁止无界自治：maxSteps 强制收敛，超限直接结束。
 */
@Injectable()
export class StateGraphOrchestrator {
  private readonly logger = new Logger(StateGraphOrchestrator.name);

  constructor(
    private readonly llm: LlmProvider,
    private readonly tools: EcommerceTools,
    private readonly registry: ToolRegistry,
    private readonly config: ConfigService,
  ) {}

  /**
   * 运行 Agent。
   * @param onEvent SSE 事件回调（可选）
   */
  async run(
    messages: ChatMessage[],
    ctx: AgentContext,
    onEvent?: (event: SseEvent) => void,
  ): Promise<AgentRun> {
    const started = Date.now();
    const maxSteps = this.config.get<number>('ai.maxSteps') ?? 12;
    const steps: AgentStep[] = [];
    const proposals: NonNullable<ToolResult['proposal']>[] = [];
    let totalTokens = 0;
    let totalCost = 0;
    let model = 'mock';
    let streamedFinal = false;
    let bufferedTokens: string[] = [];

    const history: ChatMessage[] = [...messages];
    const emit = (type: SseEvent['type'], data: any) => {
      if (!onEvent) return;
      onEvent({ type, data, timestamp: Date.now() });
    };

    emit('start', { sessionId: ctx.sessionId, maxSteps });

    let finalMessage = '';
    let step = 0;

    while (step < maxSteps) {
      step += 1;

      // ---------- THINK ----------
      const response = await this.llm.complete({
        messages: history,
        tools: this.registry.toFunctionSchemas(),
        stream: !!onEvent,
        onToken: onEvent
          ? (delta: string) => {
              bufferedTokens.push(delta);
            }
          : undefined,
      });
      totalTokens += response.tokens;
      totalCost += response.costMicro;
      model = response.model || model;

      emit('thought', {
        step,
        content: response.content,
        toolCalls: response.toolCalls,
      });

      // ---------- 工具调用 ----------
      if (!response.toolCalls.length) {
        finalMessage = response.content || '我已经理解您的需求。';
        // 真流式：模型已逐块输出时直接转发，不再本地切片
        for (const delta of bufferedTokens) {
          emit('token', { content: delta });
        }
        streamedFinal = bufferedTokens.length > 0;
        history.push({ role: 'assistant', content: finalMessage });
        break;
      }
      bufferedTokens = [];

      const stepRecord: AgentStep = {
        node: 'TOOL',
        thought: response.content,
        toolCalls: response.toolCalls,
        toolResults: [],
        createdAt: Date.now(),
      };

      for (const call of response.toolCalls) {
        emit('tool_call', { step, name: call.name, arguments: call.arguments });

        const result = await this.tools.invoke(call.name, call.arguments, ctx);
        stepRecord.toolResults.push(result);

        emit('tool_result', {
          step,
          name: call.name,
          ok: result.ok,
          error: result.error,
          data: result.proposal ? { proposal: result.proposal } : result.data,
        });

        if (result.proposal) {
          proposals.push(result.proposal);
          emit('proposal', result.proposal);
        }

        history.push({
          role: 'tool',
          content: JSON.stringify(
            result.proposal
              ? { proposal: result.proposal }
              : result.ok
                ? result.data
                : { error: result.error },
          ),
        });
      }

      steps.push(stepRecord);
    }

    if (step >= maxSteps && !finalMessage) {
      finalMessage =
        '本次会话已达到最大执行步数，已停止进一步操作。如需继续，请补充说明。';
      history.push({ role: 'assistant', content: finalMessage });
    }

    // ---------- 生成最终回复 ----------
    if (!finalMessage) {
      finalMessage = '已为你处理完成。';
    }

    // mock 或未透传模型流时，退回本地切片输出
    if (!streamedFinal) {
      for (const chunk of this.chunkText(finalMessage)) {
        emit('token', { content: chunk });
      }
    }

    const run: AgentRun = {
      steps,
      finalMessage,
      proposals,
      tokens: totalTokens,
      costMicro: totalCost,
      latencyMs: Date.now() - started,
      model,
      scene: ctx.scene,
    };

    emit('done', {
      stepCount: steps.length,
      proposalCount: proposals.length,
      tokens: totalTokens,
      costMicro: totalCost,
      model,
      latencyMs: run.latencyMs,
    });

    return run;
  }

  /** 按标点切分模拟流式输出 */
  private chunkText(text: string): string[] {
    if (!text) return [];
    const chunks: string[] = [];
    let buffer = '';
    for (const ch of text) {
      buffer += ch;
      if ('，。！？；,.!?;'.includes(ch) || buffer.length >= 12) {
        chunks.push(buffer);
        buffer = '';
      }
    }
    if (buffer) chunks.push(buffer);
    return chunks;
  }
}
