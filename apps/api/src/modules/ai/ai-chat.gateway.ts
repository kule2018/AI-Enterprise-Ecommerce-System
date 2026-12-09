import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomUUID } from 'crypto';
import { Duplex } from 'stream';
import { IncomingMessage } from 'http';
import { ApiKeyAuthService } from '../../common/guards/api-key-auth.service';
import type { AuthUser } from '../../common/guards/jwt-auth.guard';
import { CircuitBreakerService } from '../../common/modules/resilience/circuit-breaker.service';
import { TraceService } from '../../common/utils/trace';
import { UserService } from '../user/user.service';
import { AiSessionService } from './ai-session.service';
import { ProposalService } from './proposal.service';

interface WsClient {
  socket: Duplex;
  buffer: Buffer;
  fragments: string[];
  user?: AuthUser;
  traceId?: string;
  closed: boolean;
}

interface ChatPayload {
  type?: string;
  message?: string;
  sessionId?: string;
  traceId?: string;
  scene?: string;
  proposalId?: string;
  oneTimeTicket?: string;
  reason?: string;
  history?: Array<{ role: string; content: string }>;
}

const WS_PATHS = new Set(['/ws/ai-chat', '/api/ws/ai-chat']);
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_FRAME_BYTES = 2 * 1024 * 1024;

/**
 * 接入层 WebSocket 对话入口（文档 2.2）。
 * 直接挂载到 Nest HTTP Server 的 upgrade 事件，避免引入额外适配器依赖。
 * 桥接 AI Agent 的 SSE 流，并复用会话持久化、Trace 与熔断。
 */
@Injectable()
export class AiChatGateway implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AiChatGateway.name);
  private readonly clients = new Map<Duplex, WsClient>();
  private server: any;
  private readonly upgradeHandler = (
    req: IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ): void => {
    void this.handleUpgrade(req, socket, head);
  };

  constructor(
    private readonly adapterHost: HttpAdapterHost,
    private readonly config: ConfigService,
    private readonly jwtService: JwtService,
    private readonly userService: UserService,
    private readonly apiKeyAuth: ApiKeyAuthService,
    private readonly sessions: AiSessionService,
    private readonly proposals: ProposalService,
    private readonly trace: TraceService,
    private readonly breaker: CircuitBreakerService,
  ) {}

  onModuleInit(): void {
    this.server = this.adapterHost.httpAdapter.getHttpServer();
    this.server.on('upgrade', this.upgradeHandler);
    this.logger.log('WebSocket 对话入口已挂载: /ws/ai-chat');
  }

  onModuleDestroy(): void {
    this.server?.removeListener('upgrade', this.upgradeHandler);
    for (const client of this.clients.values()) {
      client.socket.destroy();
    }
    this.clients.clear();
  }

  private async handleUpgrade(
    req: IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ): Promise<void> {
    const path = (req.url ?? '').split('?')[0];
    if (!WS_PATHS.has(path)) return;

    const key = this.header(req, 'sec-websocket-key');
    if (!key) {
      this.rejectUpgrade(socket, 400, 'Missing Sec-WebSocket-Key');
      return;
    }
    // 提案确认接口实施 Origin 白名单（文档 2.2）
    if (!this.isOriginAllowed(req)) {
      this.rejectUpgrade(socket, 403, 'Origin not allowed');
      return;
    }

    try {
      const user = await this.authenticate(req, path);
      const accept = createHash('sha1')
        .update(`${key}${WS_GUID}`)
        .digest('base64');
      socket.write(
        'HTTP/1.1 101 Switching Protocols\r\n' +
          'Upgrade: websocket\r\n' +
          'Connection: Upgrade\r\n' +
          `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
      );
      const client: WsClient = {
        socket,
        buffer: Buffer.alloc(0),
        fragments: [],
        user,
        traceId: this.header(req, 'x-trace-id'),
        closed: false,
      };
      this.clients.set(socket, client);
      this.send(client, {
        type: 'connected',
        traceId: client.traceId ?? randomUUID().replace(/-/g, ''),
        user: { userId: user.userId, tenantId: user.tenantId },
      });
      if (head?.length) this.handleData(client, head);
      socket.on('data', (chunk: Buffer) => this.handleData(client, chunk));
      socket.on('close', () => this.clients.delete(socket));
      socket.on('error', () => this.clients.delete(socket));
    } catch (error) {
      const message = (error as Error)?.message ?? 'Unauthorized';
      this.rejectUpgrade(socket, 401, message);
    }
  }

  private rejectUpgrade(socket: Duplex, status: number, reason: string): void {
    const text =
      status === 401
        ? 'Unauthorized'
        : status === 403
          ? 'Forbidden'
          : 'Bad Request';
    socket.write(
      `HTTP/1.1 ${status} ${text}\r\n` +
        'Content-Type: text/plain; charset=utf-8\r\n' +
        `Content-Length: ${Buffer.byteLength(reason)}\r\n` +
        'Connection: close\r\n\r\n' +
        reason,
    );
    socket.destroy();
  }

  /** Origin 白名单：仅允许配置的 Web 源或无 Origin 的服务端调用 */
  private isOriginAllowed(req: IncomingMessage): boolean {
    const origin = this.header(req, 'origin');
    if (!origin) return true;
    const allowList = (
      this.config.get<string>('app.webOrigin') ?? 'http://localhost:5173'
    )
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean);
    if (!allowList.length) return true;
    return allowList.some((allowed) => {
      try {
        const allowedUrl = new URL(allowed);
        const originUrl = new URL(origin);
        return (
          allowedUrl.host === originUrl.host &&
          allowedUrl.protocol === originUrl.protocol
        );
      } catch {
        return allowed === origin;
      }
    });
  }

  private async authenticate(req: IncomingMessage, path: string): Promise<AuthUser> {
    const query = new URL(req.url ?? path, 'http://localhost').searchParams;
    const apiKey =
      this.header(req, 'x-api-key') ??
      query.get('apiKey') ??
      query.get('x-api-key');
    if (apiKey) {
      const headers: Record<string, string> = { ...req.headers } as any;
      headers['x-api-key'] = apiKey;
      const mapped = [
        ['x-api-timestamp', 'apiTimestamp'],
        ['x-api-nonce', 'apiNonce'],
        ['x-api-signature', 'signature'],
      ] as const;
      for (const [headerName, queryName] of mapped) {
        const value = this.header(req, headerName) ?? query.get(queryName);
        if (value) headers[headerName] = value;
      }
      const result = await this.apiKeyAuth.verify({
        headers,
        method: 'GET',
        originalUrl: path,
        url: req.url,
        body: {},
        rawBody: '',
      });
      return result.user;
    }

    const authorization = this.header(req, 'authorization');
    const token =
      query.get('token') ??
      (authorization?.startsWith('Bearer ')
        ? authorization.slice(7).trim()
        : undefined);
    if (!token) throw new Error('Missing websocket auth token');

    const payload = await this.jwtService.verifyAsync(token, {
      secret: this.jwtService['options']?.secret ?? undefined,
    });
    const active = await this.userService.isActive(payload.sub);
    if (!active) throw new Error('Account inactive');
    return {
      userId: payload.sub,
      username: payload.username,
      tenantId: payload.tenantId,
      orgId: payload.orgId ?? null,
      userType: payload.userType,
      roles: payload.roles ?? [],
      permissions: payload.permissions ?? [],
      dataScope: payload.dataScope ?? 'SELF',
      jti: payload.jti,
    };
  }

  private handleData(client: WsClient, chunk: Buffer): void {
    if (client.closed) return;
    client.buffer = Buffer.concat([client.buffer, chunk]);

    while (client.buffer.length >= 2) {
      const buf = client.buffer;
      const first = buf[0];
      const second = buf[1];
      const fin = (first & 0x80) !== 0;
      const opcode = first & 0x0f;
      const masked = (second & 0x80) !== 0;
      let length = second & 0x7f;
      let offset = 2;

      if (length === 126) {
        if (buf.length < 4) return;
        length = buf.readUInt16BE(2);
        offset = 4;
      } else if (length === 127) {
        if (buf.length < 10) return;
        const big = buf.readBigUInt64BE(2);
        if (big > BigInt(MAX_FRAME_BYTES)) {
          this.sendError(client, '消息体过大');
          this.close(client);
          return;
        }
        length = Number(big);
        offset = 10;
      }
      if (length > MAX_FRAME_BYTES) {
        this.sendError(client, '消息体过大');
        this.close(client);
        return;
      }

      let payload: Buffer;
      if (masked) {
        if (buf.length < offset + 4 + length) return;
        const mask = buf.subarray(offset, offset + 4);
        payload = Buffer.from(
          buf.subarray(offset + 4, offset + 4 + length),
        );
        for (let i = 0; i < payload.length; i += 1) {
          payload[i] ^= mask[i % 4];
        }
        client.buffer = buf.subarray(offset + 4 + length);
      } else {
        if (buf.length < offset + length) return;
        payload = Buffer.from(buf.subarray(offset, offset + length));
        client.buffer = buf.subarray(offset + length);
      }

      if (opcode === 0x08) {
        this.close(client);
        return;
      }
      if (opcode === 0x09) {
        this.sendFrame(client.socket, payload.toString('utf8'), 0x0a);
        continue;
      }
      if (opcode === 0x0a) continue;
      if (opcode !== 0x01 && opcode !== 0x02 && opcode !== 0x00) continue;

      if (!fin || opcode === 0x00) {
        client.fragments.push(payload.toString('utf8'));
        if (!fin) continue;
        const text = client.fragments.join('');
        client.fragments = [];
        this.handleMessage(client, text);
        continue;
      }
      this.handleMessage(client, payload.toString('utf8'));
    }
  }

  private handleMessage(client: WsClient, raw: string): void {
    let payload: ChatPayload;
    try {
      payload = JSON.parse(raw);
    } catch {
      this.sendError(client, '消息不是合法 JSON');
      return;
    }
    if (payload.type === 'ping') {
      this.send(client, { type: 'pong', timestamp: Date.now() });
      return;
    }
    if (payload.type === 'history') {
      void this.handleHistory(client, payload).catch((error) => {
        this.sendError(client, (error as Error)?.message ?? '历史读取失败');
      });
      return;
    }
    if (payload.type === 'proposal:confirm') {
      void this.handleProposalConfirm(client, payload).catch((error) => {
        this.sendError(client, (error as Error)?.message ?? '提案确认失败');
      });
      return;
    }
    if (payload.type === 'proposal:reject') {
      void this.handleProposalReject(client, payload).catch((error) => {
        this.sendError(client, (error as Error)?.message ?? '提案拒绝失败');
      });
      return;
    }
    if (payload.type && payload.type !== 'chat') {
      this.sendError(client, `未知消息类型: ${payload.type}`);
      return;
    }
    void this.handleChat(client, payload).catch((error) => {
      this.sendError(client, (error as Error)?.message ?? '对话处理失败');
    });
  }

  /** 会话历史：滑动窗口 + 摘要 */
  private async handleHistory(
    client: WsClient,
    payload: ChatPayload,
  ): Promise<void> {
    const user = client.user;
    if (!user) {
      this.sendError(client, '连接未认证');
      return;
    }
    const sessionKey = payload.sessionId;
    if (!sessionKey) {
      this.sendError(client, '缺少 sessionId');
      return;
    }
    const sessions = await this.sessions.listSessions(
      user.tenantId,
      user.userId,
    );
    const session = sessions.find((s) => s.sessionKey === sessionKey);
    if (!session) {
      this.send(client, {
        type: 'history:ack',
        code: 0,
        data: { messages: [], summary: null },
        traceId: client.traceId,
      });
      return;
    }
    const context = await this.sessions.getContext(session.id);
    this.send(client, {
      type: 'history:ack',
      code: 0,
      data: {
        sessionId: session.id,
        sessionKey: session.sessionKey,
        title: session.title,
        summary: context.summary,
        messages: context.messages.map((m) => ({
          role: m.role,
          content: m.content,
          createdAt: m.createdAt,
        })),
      },
      traceId: client.traceId,
    });
  }

  /** 提案确认：复用 REST 链路的审批闸门与幂等执行 */
  private async handleProposalConfirm(
    client: WsClient,
    payload: ChatPayload,
  ): Promise<void> {
    const user = client.user;
    if (!user) {
      this.sendError(client, '连接未认证');
      return;
    }
    if (!payload.proposalId || !payload.oneTimeTicket) {
      this.sendError(client, '缺少 proposalId 或一次性票据');
      return;
    }
    const result = await this.proposals.confirm(
      payload.proposalId,
      user.userId,
      payload.oneTimeTicket,
    );
    this.send(client, {
      type: 'proposal:ack',
      code: 0,
      action: 'confirm',
      data: result,
      traceId: client.traceId,
    });
  }

  private async handleProposalReject(
    client: WsClient,
    payload: ChatPayload,
  ): Promise<void> {
    const user = client.user;
    if (!user) {
      this.sendError(client, '连接未认证');
      return;
    }
    if (!payload.proposalId) {
      this.sendError(client, '缺少 proposalId');
      return;
    }
    const proposal = await this.proposals.reject(
      payload.proposalId,
      user.userId,
      payload.reason,
    );
    this.send(client, {
      type: 'proposal:ack',
      code: 0,
      action: 'reject',
      data: proposal,
      traceId: client.traceId,
    });
  }

  private async handleChat(
    client: WsClient,
    payload: ChatPayload,
  ): Promise<void> {
    const user = client.user;
    if (!user) {
      this.sendError(client, '连接未认证');
      return;
    }
    const message = String(payload.message ?? '').trim();
    if (!message) {
      this.sendError(client, '消息内容不能为空');
      return;
    }

    const traceId =
      String(client.traceId ?? payload.traceId ?? '').replace(/-/g, '') ||
      randomUUID().replace(/-/g, '');
    const startedAt = Date.now();
    await this.trace.run(
      {
        traceId,
        spanId: randomUUID().replace(/-/g, '').slice(0, 16),
        requestId: traceId,
        startedAt,
        userId: user.userId,
        tenantId: user.tenantId,
      },
      async () => {
        const span = this.trace.startSpan('ws.chat', {
          messageLength: message.length,
        });
        try {
          const session = await this.sessions.ensureSession({
            tenantId: user.tenantId,
            userId: user.userId,
            sessionKey: payload.sessionId || undefined,
            scene: 'CHAT',
          });
          await this.sessions.appendMessage({
            tenantId: user.tenantId,
            sessionId: session.id,
            role: 'user',
            content: message,
          });
          const { messages, summary } = await this.sessions.getContext(
            session.id,
            20,
          );
          // getContext 包含刚写入的当前用户消息，Agent 会自行追加当前输入
          const history = messages
            .slice(0, -1)
            .map((m) => ({ role: m.role, content: m.content }));
          if (summary) {
            history.unshift({ role: 'system', content: summary });
          }

          const agentPort = Number(this.config.get('ai.agentPort')) || 3100;
          const agentUrl = `http://127.0.0.1:${agentPort}/agent/agent/chat/stream`;
          const internalToken = this.config.get<string>('ai.internalToken');
          const response = await this.breaker.execute(
            'ai-agent-chat',
            async () =>
              fetch(agentUrl, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'x-internal-token': internalToken ?? '',
                  'x-trace-id': traceId,
                },
                body: JSON.stringify({
                  message,
                  sessionId: session.sessionKey,
                  tenantId: user.tenantId,
                  userId: user.userId,
                  traceId,
                  scene: payload.scene,
                  history,
                }),
              }),
            { timeoutMs: 20_000 },
          );
          if (!response.ok) {
            throw new Error(`AI Agent 响应异常: ${response.status}`);
          }

          const streamResult = await this.consumeSse(client, response, traceId, session.sessionKey);
          await this.sessions.appendMessage({
            tenantId: user.tenantId,
            sessionId: session.id,
            role: 'assistant',
            content: streamResult.answer || '（无文本输出）',
            proposalId: streamResult.proposals?.[0]?.proposalNo ?? null,
            tokens: streamResult.tokens,
            costMicro: streamResult.costMicro,
            latencyMs: Date.now() - startedAt,
            model: streamResult.model ?? null,
            citations: streamResult.citations,
          });
          this.trace.endSpan(span);
          this.send(client, {
            type: 'chat:ack',
            code: 0,
            message: 'ok',
            data: streamResult,
            traceId,
            timestamp: new Date().toISOString(),
          });
        } catch (error) {
          this.trace.endSpan(span, error);
          this.send(client, {
            type: 'chat:ack',
            code: -1,
            message: (error as Error)?.message ?? '对话处理失败',
            data: null,
            traceId,
            timestamp: new Date().toISOString(),
          });
        }
      },
    );
  }

  private async consumeSse(
    client: WsClient,
    response: Response,
    traceId: string,
    sessionKey: string,
  ): Promise<{
    answer: string;
    tokens: number;
    costMicro: number;
    model: string | null;
    proposals: any[];
    citations: any[];
  }> {
    const reader = response.body?.getReader();
    if (!reader) throw new Error('AI Agent 未返回可读流');
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let answer = '';
    let tokens = 0;
    let costMicro = 0;
    let model: string | null = null;
    let proposals: any[] = [];
    let citations: any[] = [];

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index: number;
      while ((index = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        let event = 'message';
        const dataLines: string[] = [];
        for (const line of block.split(/\r?\n/)) {
          if (line.startsWith('event:')) event = line.slice(6).trim();
          if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
        }
        if (!dataLines.length) continue;
        const rawData = dataLines.join('\n');
        let data: any = rawData;
        try {
          data = JSON.parse(rawData);
        } catch {
          // 保留原始文本
        }
        this.send(client, {
          type: 'chat:event',
          event,
          data,
          traceId,
          sessionId: sessionKey,
        });

        if (event === 'token' || event === 'done') {
          answer += String(data?.content ?? data?.text ?? data?.message ?? '');
          tokens += Number(data?.tokens ?? 0);
          if (data?.model) model = String(data.model);
        }
        if (event === 'tool_result' && data?.name === 'search_knowledge') {
          const hits = Array.isArray(data?.data)
            ? data.data
            : Array.isArray(data?.data?.hits)
              ? data.data.hits
              : [];
          if (hits.length) {
            citations = hits.slice(0, 5).map((h: any) => ({
              knowledgeId: h.knowledgeId,
              title: h.title,
              chunkIndex: h.chunkIndex,
              score: h.score,
            }));
          }
        }
        if (event === 'final') {
          answer = String(data?.finalMessage ?? answer);
          tokens = Number(data?.tokens ?? tokens);
          costMicro = Number(data?.costMicro ?? 0);
          model = data?.model ? String(data.model) : model;
          proposals = Array.isArray(data?.proposals) ? data.proposals : [];
        }
      }
    }
    return { answer, tokens, costMicro, model, proposals, citations };
  }

  private sendError(client: WsClient, message: string): void {
    this.send(client, {
      type: 'error',
      message,
      timestamp: new Date().toISOString(),
    });
  }

  private send(client: WsClient, payload: unknown): void {
    if (client.closed || client.socket.destroyed) return;
    this.sendFrame(client.socket, JSON.stringify(payload));
  }

  private sendFrame(socket: Duplex, text: string, opcode = 0x01): void {
    if (socket.destroyed) return;
    const payload = Buffer.from(text, 'utf8');
    const length = payload.length;
    let header: Buffer;
    if (length < 126) {
      header = Buffer.alloc(2);
      header[1] = length;
    } else if (length < 65_536) {
      header = Buffer.alloc(4);
      header[1] = 126;
      header.writeUInt16BE(length, 2);
    } else {
      header = Buffer.alloc(10);
      header[1] = 127;
      header.writeBigUInt64BE(BigInt(length), 2);
    }
    header[0] = 0x80 | opcode;
    socket.write(Buffer.concat([header, payload]));
  }

  private close(client: WsClient): void {
    if (client.closed) return;
    client.closed = true;
    this.sendFrame(client.socket, '', 0x08);
    client.socket.end();
    this.clients.delete(client.socket);
  }

  private header(req: IncomingMessage, name: string): string | undefined {
    const value = req.headers?.[name.toLowerCase()];
    return Array.isArray(value) ? value[0] : value;
  }
}
