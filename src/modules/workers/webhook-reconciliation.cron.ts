import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../common/prisma.service';

@Injectable()
export class WebhookReconciliationCron {
  constructor(private prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async reconcile() {
    const pendingWebhooks = await this.prisma.webhookEvent.findMany({
      where: { processedAt: null },
      take: 100,
      orderBy: { createdAt: 'asc' }
    });
    for (const event of pendingWebhooks) {
      const payment = await this.prisma.payment.findFirst({ where: { gatewayRef: event.gatewayRef } });
      if (!payment) continue;
      if (event.eventType === 'payment.succeeded' && payment.status !== 'SUCCESS') {
        await this.prisma.payment.update({ where: { id: payment.id }, data: { status: 'SUCCESS' } });
      }
      if (event.eventType === 'payment.failed' && payment.status === 'PROCESSING') {
        await this.prisma.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } });
      }
      await this.prisma.webhookEvent.update({ where: { id: event.id }, data: { processedAt: new Date(), paymentId: payment.id } });
    }
    await this.prisma.payment.updateMany({
      where: { status: 'PROCESSING', lockedAt: { lt: new Date(Date.now() - 5 * 60_000) } },
      data: { status: 'FAILED', failureReason: 'Reconciliation timeout' }
    });
  }
}
