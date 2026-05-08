import { Module } from '@nestjs/common';
import { RedisService } from '../common/redis.service';
import { QueueService } from './queue.service';

@Module({
  providers: [RedisService, QueueService],
  exports: [QueueService, RedisService]
})
export class QueuesModule {}
