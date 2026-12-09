import { Global, Module } from '@nestjs/common';
import { TraceService } from '../../utils/trace';

/** 全局 Trace 服务模块（落地约束 #8：全链路 Trace） */
@Global()
@Module({
  providers: [TraceService],
  exports: [TraceService],
})
export class TraceModule {}
