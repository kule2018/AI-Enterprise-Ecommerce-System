import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { RequirePermissions } from '../../common/decorators/public.decorator';
import { EventBus } from '../../common/modules/mq/event-bus';

/** 事件总线运维入口：死信查询与重放（文档 9.2） */
@Controller('events')
export class EventController {
  constructor(private readonly eventBus: EventBus) {}

  /** 死信列表 */
  @RequirePermissions('audit:list')
  @Get('dead-letters')
  async deadLetters(@Query('status') status?: string) {
    return { list: await this.eventBus.listDeadLetters(status) };
  }

  /** 重放死信 */
  @RequirePermissions('audit:list')
  @Post('dead-letters/:id/replay')
  async replay(@Param('id') id: string) {
    return this.eventBus.replayDeadLetter(id);
  }
}
