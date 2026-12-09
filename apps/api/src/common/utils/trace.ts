import { AsyncLocalStorage } from 'async_hooks';

export interface TraceContext {
  traceId: string;
  spanId: string;
  userId?: string;
  tenantId?: string;
  requestId: string;
  startedAt: number;
}

const storage = new AsyncLocalStorage<TraceContext>();

/** 简易 span 计时器 */
export interface Span {
  name: string;
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  startTime: number;
  endTime?: number;
  durationMs?: number;
  status: 'OK' | 'ERROR';
  attributes?: Record<string, unknown>;
  events?: { name: string; timestamp: number; attributes?: Record<string, unknown> }[];
}

export class TraceService {
  private readonly spans: Span[] = [];
  private readonly maxSpans = 2000;

  run<T>(ctx: TraceContext, fn: () => T): T {
    return storage.run(ctx, fn);
  }

  getContext(): TraceContext | undefined {
    return storage.getStore();
  }

  get traceId(): string {
    return storage.getStore()?.traceId ?? 'no-trace';
  }

  startSpan(name: string, attributes?: Record<string, unknown>): Span {
    const ctx = storage.getStore();
    const span: Span = {
      name,
      traceId: ctx?.traceId ?? 'no-trace',
      spanId: Math.random().toString(36).slice(2, 10),
      parentSpanId: undefined,
      startTime: Date.now(),
      status: 'OK',
      attributes,
      events: [],
    };
    this.spans.push(span);
    if (this.spans.length > this.maxSpans) this.spans.shift();
    return span;
  }

  endSpan(span: Span, error?: unknown): void {
    span.endTime = Date.now();
    span.durationMs = span.endTime - span.startTime;
    if (error) {
      span.status = 'ERROR';
      span.events?.push({
        name: 'exception',
        timestamp: Date.now(),
        attributes: { message: (error as Error)?.message ?? String(error) },
      });
    }
  }

  /** 包装一个函数，自动记录 span */
  async trace<T>(name: string, fn: () => Promise<T>, attributes?: Record<string, unknown>): Promise<T> {
    const span = this.startSpan(name, attributes);
    try {
      const result = await fn();
      this.endSpan(span);
      return result;
    } catch (e) {
      this.endSpan(span, e);
      throw e;
    }
  }

  listSpans(traceId?: string): Span[] {
    if (!traceId) return [...this.spans];
    return this.spans.filter((s) => s.traceId === traceId);
  }

  clear(): void {
    this.spans.length = 0;
  }
}

export const TRACE_STORAGE = storage;
