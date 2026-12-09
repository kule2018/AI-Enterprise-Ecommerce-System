import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { QueryFailedError } from 'typeorm';

/**
 * 全局异常过滤器：统一错误码与错误响应结构。
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request & { traceId?: string }>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 50000;
    let message = '服务器内部错误';
    let details: unknown = undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      // 默认业务码由 HTTP 状态派生，业务异常可携带自定义码（文档 24.2）
      code = status * 100;
      const payload = exception.getResponse();
      if (typeof payload === 'string') {
        message = payload;
      } else if (payload && typeof payload === 'object') {
        const obj = payload as Record<string, unknown>;
        message = (obj.message as string) ?? exception.message;
        if (Array.isArray(obj.message)) {
          message = (obj.message as string[]).join('; ');
        }
        // 业务异常携带统一业务码（文档 24.2 错误码规范）
        if (typeof obj.code === 'number') {
          code = obj.code;
        }
        if (obj.details !== undefined) {
          details = obj.details;
        }
      }
    } else if (exception instanceof QueryFailedError) {
      const driverError = exception.driverError as { code?: string; message?: string };
      // 唯一约束冲突 -> 幂等/重复提交
      if (driverError?.code === 'SQLITE_CONSTRAINT' || driverError?.code === 'ER_DUP_ENTRY') {
        status = HttpStatus.CONFLICT;
        code = 40900;
        message = '数据已存在或重复提交';
      } else {
        status = HttpStatus.BAD_REQUEST;
        code = 40000;
        message = driverError?.message ?? '数据库操作失败';
      }
    } else if (exception instanceof Error) {
      message = exception.message;
      if (message.includes('获取分布式锁失败')) {
        status = HttpStatus.CONFLICT;
        code = 40901;
      }
    }

    if (status >= 500) {
      this.logger.error(
        `${req?.method} ${req?.url} -> ${status} ${message}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    } else {
      this.logger.warn(`${req?.method} ${req?.url} -> ${status} ${message}`);
    }

    res.status(status).json({
      code,
      message,
      data: null,
      ...(details !== undefined ? { details } : {}),
      traceId: req?.traceId,
      timestamp: Date.now(),
    });
  }
}
