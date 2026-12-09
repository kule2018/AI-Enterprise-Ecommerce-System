import { HttpException, HttpStatus } from '@nestjs/common';
import { BizCode, BIZ_CODE_HTTP_STATUS } from './error-codes';

/**
 * 业务异常：携带统一业务码与明细（文档 24.2 错误响应规范）。
 */
export class BusinessException extends HttpException {
  constructor(
    code: BizCode | number,
    message: string,
    details?: unknown,
    status?: number,
  ) {
    const httpStatus =
      status ?? BIZ_CODE_HTTP_STATUS[code as number] ?? HttpStatus.BAD_REQUEST;
    super({ code, message, details }, httpStatus);
  }
}
