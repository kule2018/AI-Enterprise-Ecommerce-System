import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AiSession } from '../../database/entities/ai.session.entity';
import { AiMessage } from '../../database/entities/ai.message.entity';
import { Knowledge } from '../../database/entities/ai.knowledge.entity';
import { EmbeddingService } from '../search/embedding.service';
import { generateId } from '../../common/utils/id';

/**
 * AI 会话与消息管理（文档 10.3）：
 * 会话管理与历史消息持久化；上下文管理：滑动窗口 + 摘要压缩。
 */
@Injectable()
export class AiSessionService {
  private readonly logger = new Logger(AiSessionService.name);
  /** 滑动窗口保留的最大消息条数 */
  private readonly windowSize = 20;

  constructor(
    @InjectRepository(AiSession)
    private readonly sessionRepo: Repository<AiSession>,
    @InjectRepository(AiMessage)
    private readonly messageRepo: Repository<AiMessage>,
    @InjectRepository(Knowledge)
    private readonly knowledgeRepo: Repository<Knowledge>,
    private readonly embeddings: EmbeddingService,
  ) {}

  async ensureSession(params: {
    tenantId: string;
    userId: string;
    sessionKey?: string;
    scene?: string;
  }): Promise<AiSession> {
    if (params.sessionKey) {
      const existing = await this.sessionRepo.findOne({
        where: { sessionKey: params.sessionKey },
      });
      if (existing) {
        existing.lastActiveAt = new Date();
        await this.sessionRepo.save(existing);
        return existing;
      }
    }
    const sessionKey = params.sessionKey ?? generateId('sess');
    const session = await this.sessionRepo.save(
      this.sessionRepo.create({
        sessionKey,
        tenantId: params.tenantId,
        userId: params.userId,
        title: '新会话',
        scene: params.scene ?? 'CHAT',
        lastActiveAt: new Date(),
      }),
    );
    return session;
  }

  async appendMessage(params: {
    tenantId: string;
    sessionId: string;
    role: 'user' | 'assistant' | 'system' | 'tool';
    content: string;
    toolCalls?: any;
    proposalId?: string;
    tokens?: number;
    costMicro?: number;
    latencyMs?: number;
    model?: string;
    citations?: any[];
  }): Promise<AiMessage> {
    const message = await this.messageRepo.save(
      this.messageRepo.create({
        tenantId: params.tenantId,
        sessionId: params.sessionId,
        role: params.role,
        content: params.content,
        toolCalls: params.toolCalls ? JSON.stringify(params.toolCalls) : null,
        proposalId: params.proposalId ?? null,
        tokens: params.tokens ?? 0,
        costMicro: params.costMicro ?? 0,
        latencyMs: params.latencyMs ?? 0,
        model: params.model ?? null,
        citations: params.citations?.length
          ? JSON.stringify(params.citations)
          : null,
      }),
    );

    const session = await this.sessionRepo.findOne({
      where: { id: params.sessionId },
    });
    if (session) {
      session.messageCount += 1;
      session.totalTokens += params.tokens ?? 0;
      session.totalCostMicro += params.costMicro ?? 0;
      session.lastActiveAt = new Date();
      if (
        params.role === 'user' &&
        (session.title === '新会话' || !session.title)
      ) {
        session.title = params.content.slice(0, 30);
      }
      await this.sessionRepo.save(session);
    }

    return message;
  }

  /** 读取上下文：滑动窗口 + 摘要 */
  async getContext(
    sessionId: string,
    limit = this.windowSize,
  ): Promise<{ messages: AiMessage[]; summary: string | null }> {
    const all = await this.messageRepo.find({
      where: { sessionId },
      order: { createdAt: 'ASC' },
    });
    const session = await this.sessionRepo.findOne({
      where: { id: sessionId },
    });
    const window = all.slice(-limit);

    // 超出窗口时生成摘要
    if (all.length > limit && session) {
      const older = all.slice(0, all.length - limit);
      const summary = this.buildSummary(older);
      if (summary && session.summary !== summary) {
        session.summary = summary;
        await this.sessionRepo.save(session);
      }
      return { messages: window, summary };
    }

    return { messages: window, summary: session?.summary ?? null };
  }

  private buildSummary(messages: AiMessage[]): string {
    if (!messages.length) return '';
    const userTurns = messages
      .filter((m) => m.role === 'user')
      .map((m) => m.content.slice(0, 50));
    return `历史对话摘要：${userTurns.join(' / ')}`;
  }

  async listSessions(
    tenantId: string,
    userId: string,
  ): Promise<AiSession[]> {
    return this.sessionRepo.find({
      where: { tenantId, userId },
      order: { lastActiveAt: 'DESC' },
      take: 50,
    });
  }

  // ------------------------------------------------------------ 知识库

  async createKnowledge(params: {
    tenantId: string;
    title: string;
    content: string;
    type?: string;
  }): Promise<Knowledge> {
    const chunks = this.chunk(params.content);
    const vectors = await this.embeddings.embedBatch(chunks.map((c) => c.text));
    const storedChunks = chunks.map((c, i) => ({
      ...c,
      embedding: vectors[i] ?? [],
    }));
    const knowledge = await this.knowledgeRepo.save(
      this.knowledgeRepo.create({
        tenantId: params.tenantId,
        title: params.title,
        type: params.type ?? 'FAQ',
        content: params.content,
        chunks: JSON.stringify(storedChunks),
        chunkCount: chunks.length,
        status: 'PARSED',
        hitCount: 0,
        lastHitAt: null,
      }),
    );
    return knowledge;
  }

  /** 文本切分：按段落 + 长度 */
  private chunk(content: string, maxLength = 500): Array<{ index: number; text: string }> {
    const paragraphs = content
      .split(/\n{1,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    const chunks: Array<{ index: number; text: string }> = [];
    let buffer = '';
    let index = 0;
    for (const p of paragraphs) {
      if ((buffer + p).length > maxLength && buffer) {
        chunks.push({ index: index++, text: buffer });
        buffer = '';
      }
      buffer += (buffer ? '\n' : '') + p;
    }
    if (buffer) chunks.push({ index, text: buffer });
    return chunks;
  }

  /**
   * RAG 相似度检索（文档 10.5）：query -> embedding -> 片段余弦排序 -> 命中回写。
   */
  async searchKnowledge(
    tenantId: string,
    query: string,
    topK = 5,
  ): Promise<
    Array<{
      knowledgeId: string;
      title: string;
      chunkIndex: number;
      text: string;
      score: number;
    }>
  > {
    const [queryVector, docs] = await Promise.all([
      this.embeddings.embed(query),
      this.knowledgeRepo.find({
        where: { tenantId, status: 'PARSED' },
        order: { createdAt: 'DESC' },
        take: 200,
      }),
    ]);
    if (!queryVector.length) return [];

    const hits: Array<{
      knowledgeId: string;
      title: string;
      chunkIndex: number;
      text: string;
      score: number;
    }> = [];
    for (const doc of docs) {
      if (!doc.chunks) continue;
      try {
        const chunks = JSON.parse(doc.chunks) as Array<{
          index: number;
          text: string;
          embedding: number[];
        }>;
        for (const chunk of chunks) {
          if (!chunk.embedding?.length) continue;
          const score = this.embeddings.cosineSimilarity(
            queryVector,
            chunk.embedding,
          );
          if (score <= 0) continue;
          hits.push({
            knowledgeId: doc.id,
            title: doc.title,
            chunkIndex: chunk.index,
            text: chunk.text,
            score,
          });
        }
      } catch {
        // 跳过损坏的知识片段
      }
    }

    const top = hits.sort((a, b) => b.score - a.score).slice(0, topK);
    const touched = new Set(top.map((h) => h.knowledgeId));
    await Promise.all(
      Array.from(touched).map((id) => this.recordKnowledgeHit(id)),
    );
    return top;
  }

  private async recordKnowledgeHit(knowledgeId: string): Promise<void> {
    await this.knowledgeRepo.increment({ id: knowledgeId }, 'hitCount', 1);
    await this.knowledgeRepo.update(
      { id: knowledgeId },
      { lastHitAt: new Date() },
    );
  }

  async listKnowledge(tenantId: string): Promise<Knowledge[]> {
    return this.knowledgeRepo.find({
      where: { tenantId },
      order: { createdAt: 'DESC' },
    });
  }
}
