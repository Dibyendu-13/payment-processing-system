import { Module } from '@nestjs/common';
import { QueuesModule } from '../queues/queues.module';
import { RedisRateLimitGuard } from '../common/rate-limit.guard';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';

@Module({
  imports: [QueuesModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, RedisRateLimitGuard],
  exports: [PaymentsService]
})
export class PaymentsModule {}
