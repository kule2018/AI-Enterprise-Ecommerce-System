import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ToolResult } from '../contracts/types';

/**
 * Gateway 客户端：Agent 平面访问交易微服务的唯一通道。
 * Agent 无数据库直连权限，所有调用经 Gateway 内部令牌鉴权。
 */
@Injectable()
export class GatewayClient {
  private readonly logger = new Logger(GatewayClient.name);

  constructor(private readonly config: ConfigService) {}

  private get baseUrl(): string {
    return (
      this.config.get<string>('ai.gatewayBaseUrl') ?? 'http://127.0.0.1:3000/api'
    ).replace(/\/$/, '');
  }

  private get internalToken(): string {
    return this.config.get<string>('ai.internalToken') ?? '';
  }

  /** 调用内部工具 API */
  async callTool(
    path: string,
    body: Record<string, any>,
    traceId?: string,
  ): Promise<ToolResult> {
    try {
      const resp = await fetch(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-token': this.internalToken,
          ...(traceId ? { 'x-trace-id': traceId } : {}),
        },
        body: JSON.stringify(body),
      });

      const text = await resp.text();
      let json: any = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }

      if (!resp.ok) {
        const message =
          json?.message ?? `网关调用失败 (${resp.status}): ${text.slice(0, 200)}`;
        this.logger.warn(`工具调用失败 ${path}: ${message}`);
        return { ok: false, error: message };
      }

      const data = json?.data ?? json;
      // 写提案工具：网关返回提案对象
      if (data && typeof data === 'object' && data.proposalNo && data.oneTimeTicket) {
        return {
          ok: true,
          data,
          proposal: {
            id: data.id,
            proposalNo: data.proposalNo,
            type: data.type,
            status: data.status,
            riskLevel: data.riskLevel,
            summary: data.summary,
            oneTimeTicket: data.oneTimeTicket,
            payload: data.payload,
          },
        };
      }
      return { ok: true, data };
    } catch (e) {
      const message = (e as Error).message;
      this.logger.error(`网关请求异常 ${path}: ${message}`);
      return { ok: false, error: `网关请求异常: ${message}` };
    }
  }

  /** 健康检查 */
  async ping(): Promise<boolean> {
    try {
      const resp = await fetch(`${this.baseUrl}/tenants/public`);
      return resp.ok;
    } catch {
      return false;
    }
  }
}
