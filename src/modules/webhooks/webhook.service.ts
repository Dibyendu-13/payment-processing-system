import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { QueueService } from '../queues/queue.service';

@Injectable()
export class WebhookService {
  constructor(private prisma: PrismaService, private queues: QueueService) {}

  async enqueueWebhook(payload: any, webhookId?: string) {
    if (!webhookId) throw new BadRequestException('Webhook id required');
    await this.prisma.webhookEvent.upsert({
      where: { id: webhookId },
      create: { id: webhookId, gatewayRef: payload.gatewayRef, eventType: payload.eventType, rawPayload: payload },
      update: {}
    });
    await this.queues.webhookQueue.add('process-webhook', { webhookId }, { jobId: `webhook-${webhookId}` });
    return { accepted: true };
  }
}
