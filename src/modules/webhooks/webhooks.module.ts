import { Module } from '@nestjs/common';
import { QueuesModule } from '../queues/queues.module';
import { WebhooksController } from './webhooks.controller';
import { WebhookService } from './webhook.service';

@Module({
  imports: [QueuesModule],
  controllers: [WebhooksController],
  providers: [WebhookService],
  exports: [WebhookService]
})
export class WebhooksModule {}
