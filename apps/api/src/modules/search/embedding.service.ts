import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';

/**
 * Embedding 服务（文档 10.5）。
 * - provider=mock：本地确定性哈希向量（零外部依赖，便于离线运行与 CI）
 * - provider=http：调用外部 Embedding API（OpenAI 兼容协议）
 */
@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);
  private readonly dimension = 128;
  private readonly cache = new Map<string, number[]>();

  constructor(private readonly config: ConfigService) {}

  async embed(text: string): Promise<number[]> {
    const input = (text ?? '').trim();
    if (!input) return [];

    const cached = this.cache.get(input);
    if (cached) return cached;

    let vector: number[];
    const provider = this.config.get<string>('ai.provider');
    if (provider === 'http' || provider === 'openai') {
      vector = await this.embedRemote(input);
    } else {
      vector = this.embedLocal(input);
    }

    this.cache.set(input, vector);
    if (this.cache.size > 2000) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey) this.cache.delete(firstKey);
    }
    return vector;
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    const out: number[][] = [];
    for (const t of texts) out.push(await this.embed(t));
    return out;
  }

  /** 本地确定性向量：基于 token 哈希投影 */
  private embedLocal(text: string): number[] {
    const vector = new Array(this.dimension).fill(0);
    const tokens = this.tokenize(text);
    for (const token of tokens) {
      const hash = createHash('md5').update(token).digest();
      for (let i = 0; i < this.dimension; i++) {
        const byte = hash[i % hash.length];
        vector[i] += ((byte / 255) * 2 - 1) * (token.length / 8 + 1);
      }
    }
    const norm = Math.sqrt(vector.reduce((s, v) => s + v * v, 0));
    if (norm === 0) return vector;
    return vector.map((v) => Number((v / norm).toFixed(6)));
  }

  private async embedRemote(text: string): Promise<number[]> {
    const baseUrl = this.config.get<string>('ai.providerBaseUrl');
    const apiKey = this.config.get<string>('ai.providerApiKey');
    const model = this.config.get<string>('ai.providerModel');
    if (!baseUrl || !apiKey) {
      this.logger.warn('未配置 Embedding 服务，回退本地向量');
      return this.embedLocal(text);
    }
    try {
      const resp = await fetch(`${baseUrl.replace(/\/$/, '')}/embeddings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ model, input: text }),
      });
      if (!resp.ok) {
        throw new Error(`Embedding API ${resp.status}`);
      }
      const json: any = await resp.json();
      return json?.data?.[0]?.embedding ?? this.embedLocal(text);
    } catch (e) {
      this.logger.error(`Embedding 调用失败，回退本地向量: ${(e as Error).message}`);
      return this.embedLocal(text);
    }
  }

  /** 中英文混合分词 */
  private tokenize(text: string): string[] {
    const lower = text.toLowerCase();
    const tokens: string[] = [];
    const latin = lower.match(/[a-z0-9]+/g) ?? [];
    tokens.push(...latin);
    const cjk = lower.match(/[\u4e00-\u9fa5]/g) ?? [];
    // 中文按字 + 二元组，提升召回质量
    tokens.push(...cjk);
    for (let i = 0; i < cjk.length - 1; i++) {
      tokens.push(cjk[i] + cjk[i + 1]);
    }
    return tokens.length ? tokens : [lower];
  }

  cosineSimilarity(a: number[], b: number[]): number {
    const len = Math.min(a.length, b.length);
    let dot = 0;
    let na = 0;
    let nb = 0;
    for (let i = 0; i < len; i++) {
      dot += a[i] * b[i];
      na += a[i] * a[i];
      nb += b[i] * b[i];
    }
    if (na === 0 || nb === 0) return 0;
    return dot / (Math.sqrt(na) * Math.sqrt(nb));
  }
}
