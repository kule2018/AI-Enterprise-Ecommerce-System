import { Controller, Get, Res } from '@nestjs/common';
import { Response } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { HealthService } from './health.service';

/**
 * 健康检查端点（文档 26.4）。
 *
 * 使用双前缀注册，使 K8s 探针可访问 /health 与 /api/health。
 * 直接写响应对象，不经过 ResponseInterceptor 包装，保证探针契约。
 */
@Controller(['health', 'api/health'])
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  /** 存活探针 */
  @Public()
  @Get()
  liveness(@Res() res: Response): void {
    res.status(200).json(this.healthService.checkLiveness());
  }

  /** 就绪探针：任一依赖 down 时返回 503 */
  @Public()
  @Get('ready')
  async readiness(@Res() res: Response): Promise<void> {
    const result = await this.healthService.checkReadiness();
    res.status(result.status === 'ok' ? 200 : 503).json(result);
  }
}
