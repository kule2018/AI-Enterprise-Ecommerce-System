import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { randomUUID } from 'crypto';
import { TraceService } from '../utils/trace';

/**
 * Trace 拦截器：为每个请求生成 traceId 并写入上下文与响应头。
 * 落地约束 #8：全链路 Trace + 审计日志。
 */
@Injectable()
export class TraceInterceptor implements NestInterceptor {
  constructor(private readonly traceService: TraceService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const http = context.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();

    const traceId =
      (req.headers?.['x-trace-id'] as string) ||
      req.headers?.['x-request-id'] ||
      randomUUID().replace(/-/g, '');
    const spanId = randomUUID().replace(/-/g, '').slice(0, 16);

    req.traceId = traceId;
    res?.setHeader?.('x-trace-id', traceId);

    const ctx = {
      traceId,
      spanId,
      requestId: randomUUID(),
      startedAt: Date.now(),
    };

    return this.traceService.run(ctx, () =>
      next.handle().pipe(
        tap(() => {
          const duration = Date.now() - ctx.startedAt;
          res?.setHeader?.('x-response-time', `${duration}ms`);
        }),
      ),
    );
  }
}
