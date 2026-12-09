import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChatMessage, ToolInvocation } from '../contracts/types';

export interface LlmRequest {
  messages: ChatMessage[];
  tools: Array<{
    type: 'function';
    function: { name: string; description: string; parameters: any };
  }>;
  temperature?: number;
  maxTokens?: number;
  /** 模型侧真流式；onToken 在收到 delta 时立即回调 */
  stream?: boolean;
  onToken?: (delta: string) => void;
}

export interface LlmResponse {
  content: string;
  toolCalls: ToolInvocation[];
  tokens: number;
  costMicro: number;
  model: string;
  finishReason: string;
}

/**
 * 大模型 Provider（文档 10.2）。
 * - mock：本地规则引擎，零外部依赖，可完整跑通 Agent 流程
 * - http：OpenAI 兼容协议（支持 OpenAI / 通义 / 混元等）
 */
@Injectable()
export class LlmProvider {
  private readonly logger = new Logger(LlmProvider.name);

  constructor(private readonly config: ConfigService) {}

  async complete(request: LlmRequest): Promise<LlmResponse> {
    const provider = this.config.get<string>('ai.provider');
    if (provider === 'http' || provider === 'openai') {
      return this.completeRemote(request);
    }
    return this.completeMock(request);
  }

  private async completeRemote(request: LlmRequest): Promise<LlmResponse> {
    const baseUrl = this.config.get<string>('ai.providerBaseUrl');
    const apiKey = this.config.get<string>('ai.providerApiKey');
    const model = this.config.get<string>('ai.providerModel');

    if (!baseUrl || !apiKey) {
      this.logger.warn('未配置 LLM 服务，回退 mock provider');
      return this.completeMock(request);
    }
    if (request.stream && request.onToken) {
      return this.completeRemoteStream(request, baseUrl, apiKey, model);
    }

    const started = Date.now();
    try {
      const resp = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: request.messages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
          tools: request.tools,
          temperature: request.temperature ?? 0.3,
          max_tokens: request.maxTokens ?? 1024,
        }),
      });

      if (!resp.ok) {
        throw new Error(`LLM ${resp.status}: ${(await resp.text()).slice(0, 200)}`);
      }

      const json: any = await resp.json();
      const choice = json?.choices?.[0];
      const message = choice?.message ?? {};
      const toolCalls: ToolInvocation[] = (message.tool_calls ?? []).map(
        (tc: any) => ({
          name: tc.function?.name,
          arguments: safeParse(tc.function?.arguments),
        }),
      );

      return {
        content: message.content ?? '',
        toolCalls,
        tokens: json?.usage?.total_tokens ?? 0,
        costMicro: this.estimateCost(json?.usage?.total_tokens ?? 0, model),
        model: model ?? 'unknown',
        finishReason: choice?.finish_reason ?? 'stop',
      };
    } catch (e) {
      this.logger.error(`LLM 调用失败，回退 mock: ${(e as Error).message}`);
      return this.completeMock(request);
    }
  }

  /** OpenAI 兼容流式协议：解析 SSE delta，逐块回调 onToken */
  private async completeRemoteStream(
    request: LlmRequest,
    baseUrl: string,
    apiKey: string,
    model: string,
  ): Promise<LlmResponse> {
    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);
    try {
      const resp = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          messages: request.messages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
          tools: request.tools,
          temperature: request.temperature ?? 0.3,
          max_tokens: request.maxTokens ?? 1024,
          stream: true,
          stream_options: { include_usage: true },
        }),
      });
      if (!resp.ok) {
        throw new Error(`LLM ${resp.status}: ${(await resp.text()).slice(0, 200)}`);
      }
      const reader = resp.body?.getReader();
      if (!reader) throw new Error('LLM 流式响应不可读');

      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let content = '';
      let finishReason = 'stop';
      let tokens = 0;
      const calls = new Map<number, { name: string; args: string }>();

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let index: number;
        while ((index = buffer.indexOf('\n\n')) >= 0) {
          const block = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          const dataLines = block
            .split(/\r?\n/)
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim());
          if (!dataLines.length) continue;
          const raw = dataLines.join('\n');
          if (raw === '[DONE]') continue;
          let json: any;
          try {
            json = JSON.parse(raw);
          } catch {
            continue;
          }
          if (json?.usage?.total_tokens) {
            tokens = Number(json.usage.total_tokens);
          }
          const choice = json?.choices?.[0];
          if (!choice) continue;
          if (choice.finish_reason) finishReason = choice.finish_reason;
          const delta = choice.delta ?? {};
          if (delta.content) {
            content += String(delta.content);
            request.onToken?.(String(delta.content));
          }
          for (const call of delta.tool_calls ?? []) {
            const idx = Number(call.index ?? 0);
            const entry = calls.get(idx) ?? { name: '', args: '' };
            entry.name += call.function?.name ?? '';
            entry.args += call.function?.arguments ?? '';
            calls.set(idx, entry);
          }
        }
      }

      const toolCalls: ToolInvocation[] = Array.from(calls.values()).map((c) => ({
        name: c.name,
        arguments: safeParse(c.args),
      }));
      return {
        content,
        toolCalls,
        tokens: tokens || this.estimateTokens(content),
        costMicro: this.estimateCost(tokens || this.estimateTokens(content), model),
        model: model ?? 'unknown',
        finishReason,
      };
    } catch (e) {
      this.logger.error(`LLM 流式调用失败，回退 mock: ${(e as Error).message}`);
      return this.completeMock(request);
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Mock provider：基于意图识别的规则引擎。
   * 覆盖「搜商品 / 查订单 / 查物流 / 查库存 / 加购 / 下单 / 退款 / 取消」等场景，
   * 使 Agent 全流程（读工具 -> 写提案）可离线验证。
   */
  private async completeMock(request: LlmRequest): Promise<LlmResponse> {
    const lastUser = [...request.messages]
      .reverse()
      .find((m) => m.role === 'user');
    const text = (lastUser?.content ?? '').trim();
    const lower = text.toLowerCase();

    const call = (name: string, args: Record<string, any>): ToolInvocation[] => [
      { name, arguments: args },
    ];

    // 已执行过的工具（避免重复调用同一工具）
    const usedTools = new Set(
      request.messages
        .filter((m) => m.role === 'tool')
        .map((m) => m.content.slice(0, 40)),
    );

    // 1) 退款意图
    if (
      /退款|退货|退钱|申请退/.test(text) &&
      !usedTools.has('propose_apply_refund')
    ) {
      const orderMatch = /([A-Z]{3}\d{8,})/i.exec(text);
      const amountMatch = /(\d+(?:\.\d+)?)\s*元/.exec(text);
      return {
        content: '',
        toolCalls: call('propose_apply_refund', {
          orderId: orderMatch?.[1] ?? '',
          amount: amountMatch
            ? Math.round(Number(amountMatch[1]) * 100)
            : 0,
          reason: text.slice(0, 60),
        }),
        tokens: this.estimateTokens(text),
        costMicro: 0,
        model: 'mock',
        finishReason: 'tool_calls',
      };
    }

    // 2) 取消订单
    if (/取消订单|取消.*订单|不想要了/.test(text) && !usedTools.has('propose_cancel_order')) {
      const orderMatch = /([A-Z]{3}\d{8,})/i.exec(text);
      return {
        content: '',
        toolCalls: call('propose_cancel_order', {
          orderId: orderMatch?.[1] ?? '',
          reason: '用户要求取消',
        }),
        tokens: this.estimateTokens(text),
        costMicro: 0,
        model: 'mock',
        finishReason: 'tool_calls',
      };
    }

    // 3) 下单意图
    if (
      /下单|提交订单|帮我买|购买|结算/.test(text) &&
      !usedTools.has('propose_submit_order')
    ) {
      const items = this.extractItems(text);
      if (items.length) {
        return {
          content: '',
          toolCalls: call('propose_submit_order', { items }),
          tokens: this.estimateTokens(text),
          costMicro: 0,
          model: 'mock',
          finishReason: 'tool_calls',
        };
      }
    }

    // 4) 加购意图
    if (
      /加购|加入购物车|购物车|放进购物车/.test(text) &&
      !usedTools.has('propose_add_to_cart')
    ) {
      const items = this.extractItems(text);
      if (items.length) {
        return {
          content: '',
          toolCalls: call('propose_add_to_cart', { items }),
          tokens: this.estimateTokens(text),
          costMicro: 0,
          model: 'mock',
          finishReason: 'tool_calls',
        };
      }
    }

    // 5) 物流查询
    if (/物流|快递|发货|到哪|配送/.test(text) && !usedTools.has('get_logistics')) {
      const orderMatch = /([A-Z]{3}\d{8,})/i.exec(text);
      return {
        content: '',
        toolCalls: call('get_logistics', { orderId: orderMatch?.[1] ?? '' }),
        tokens: this.estimateTokens(text),
        costMicro: 0,
        model: 'mock',
        finishReason: 'tool_calls',
      };
    }

    // 6) 订单查询
    if (/我的订单|订单状态|查订单|订单/.test(text) && !usedTools.has('get_my_orders')) {
      return {
        content: '',
        toolCalls: call('get_my_orders', {}),
        tokens: this.estimateTokens(text),
        costMicro: 0,
        model: 'mock',
        finishReason: 'tool_calls',
      };
    }

    // 7) 购物车查询
    if (/购物车/.test(text) && !usedTools.has('get_cart')) {
      return {
        content: '',
        toolCalls: call('get_cart', {}),
        tokens: this.estimateTokens(text),
        costMicro: 0,
        model: 'mock',
        finishReason: 'tool_calls',
      };
    }

    // 8) 库存查询
    if (/库存|还有货|有货吗/.test(text) && !usedTools.has('get_stock')) {
      const skuMatch = /(sku_[A-Za-z0-9]+)/.exec(text);
      return {
        content: '',
        toolCalls: call('get_stock', { skuId: skuMatch?.[1] ?? '' }),
        tokens: this.estimateTokens(text),
        costMicro: 0,
        model: 'mock',
        finishReason: 'tool_calls',
      };
    }

    // 9) 知识库检索
    if (
      /(知识库|政策|FAQ|规则|怎么申请)/i.test(text) &&
      !usedTools.has('search_knowledge')
    ) {
      return {
        content: '',
        toolCalls: call('search_knowledge', {
          query: this.extractKeyword(text),
          topK: 5,
        }),
        tokens: this.estimateTokens(text),
        costMicro: 0,
        model: 'mock',
        finishReason: 'tool_calls',
      };
    }

    // 10) 商品搜索
    if (!usedTools.has('search_products')) {
      const keyword = this.extractKeyword(text);
      if (keyword) {
        return {
          content: '',
          toolCalls: call('search_products', { keyword, pageSize: 10 }),
          tokens: this.estimateTokens(text),
          costMicro: 0,
          model: 'mock',
          finishReason: 'tool_calls',
        };
      }
    }

    // 兜底：普通问答
    const answer = this.fallbackAnswer(text);
    if (request.stream && request.onToken) {
      for (const chunk of this.chunkForMock(answer)) request.onToken(chunk);
    }
    return {
      content: answer,
      toolCalls: [],
      tokens: this.estimateTokens(text),
      costMicro: 0,
      model: 'mock',
      finishReason: 'stop',
    };
  }

  private chunkForMock(text: string): string[] {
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

  private extractKeyword(text: string): string {
    const cleaned = text
      .replace(/[，。？！,.?!]/g, ' ')
      .replace(
        /^(帮我|请|想|要|我需要|给我|推荐|搜索|查找|找一下|找|看看|有哪些|有什么|怎么买|购买|下单|加购)/,
        '',
      )
      .trim();
    return cleaned.slice(0, 50);
  }

  private extractItems(
    text: string,
  ): Array<{ skuId: string; quantity: number }> {
    const items: Array<{ skuId: string; quantity: number }> = [];
    const qtyMatch = /(\d+)\s*(件|个|台|部|双|套)/.exec(text);
    const quantity = qtyMatch ? Number(qtyMatch[1]) : 1;
    const skuMatches = text.match(/sku_[A-Za-z0-9]+/g);
    if (skuMatches?.length) {
      for (const skuId of skuMatches) items.push({ skuId, quantity });
      return items;
    }
    // 无明确 skuId 时按数量给占位，由网关侧解析失败后回落
    if (qtyMatch) {
      items.push({ skuId: '', quantity });
    }
    return items;
  }

  private fallbackAnswer(text: string): string {
    if (!text) return '您好，我是智能导购助手，请问想找什么商品？';
    return (
      `我理解您的需求是「${text}」。` +
      '我可以帮您搜索商品、对比价格、查询订单与物流。' +
      '若需要下单、加购或退款，我会先生成提案并请您确认。'
    );
  }

  private estimateTokens(text: string): number {
    return Math.ceil((text?.length ?? 0) / 1.5);
  }

  private estimateCost(tokens: number, model: string): number {
    // 以微元计费，按模型粗略估算（生产应使用真实价格表）
    const ratePerK = model?.includes('mini') ? 150 : 800;
    return Math.round((tokens / 1000) * ratePerK);
  }
}

function safeParse(value: any): Record<string, any> {
  if (typeof value !== 'string') return value ?? {};
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}
