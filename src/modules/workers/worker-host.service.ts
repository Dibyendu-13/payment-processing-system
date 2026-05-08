import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Worker } from 'bullmq';
import { randomUUID } from 'crypto';
import { PrismaService } from '../common/prisma.service';
import { QueueService } from '../queues/queue.service';
import { GatewayService, GatewayTimeoutError } from '../gateway/gateway.service';
import { PaymentsService } from '../payments/payments.service';
import { assertTransition } from '../common/state-machine';
import { PaymentStatus } from '@prisma/client';

@Injectable()
export class WorkerHostService implements OnModuleDestroy {
  private readonly logger = new Logger(WorkerHostService.name);
  private paymentWorker?: Worker;
  private webhookWorker?: Worker;
  constructor(private queues: QueueService, private prisma: PrismaService, private gateway: GatewayService, private payments: PaymentsService) {}

  async start() {
    this.paymentWorker = new Worker(this.queues.paymentQueue.name, async (job) => this.processPayment(job.data.paymentId), { connection: this.queues.connection });
    this.webhookWorker = new Worker(this.queues.webhookQueue.name, async (job) => this.processWebhook(job.data.webhookId), { connection: this.queues.connection });
  }

  async onModuleDestroy() {
    await this.paymentWorker?.close();
    await this.webhookWorker?.close();
  }

  private async processPayment(paymentId: string) {
    const workerId = randomUUID();
    const payment = await this.payments.markProcessing(paymentId, workerId);
    if (!payment) return;
    try {
      const result = await this.gateway.charge({ paymentId, amount: payment.amount, currency: payment.currency });
      const terminalStatus: PaymentStatus = result.status === 'SUCCESS' ? 'SUCCESS' : 'FAILED';
      await this.prisma.$transaction(async (tx) => {
        const current = await tx.payment.findUnique({ where: { id: paymentId } });
        if (!current) return;
        if (current.status !== 'PROCESSING') return;
        assertTransition('PROCESSING', terminalStatus);
        await tx.payment.update({
          where: { id: paymentId },
          data: {
            status: terminalStatus,
            gatewayRef: result.gatewayRef,
            failureReason: terminalStatus === 'FAILED' ? 'Gateway declined' : null
          }
        });
      });
    } catch (err) {
      if (err instanceof GatewayTimeoutError) {
        this.logger.warn({ msg: 'gateway_timeout', paymentId, workerId });
        await this.prisma.payment.updateMany({
          where: { id: paymentId, status: 'PROCESSING' },
          data: { status: 'FAILED', failureReason: 'Gateway timeout' }
        });
        throw err;
      }
      await this.prisma.payment.updateMany({
        where: { id: paymentId, status: 'PROCESSING' },
        data: { status: 'FAILED', failureReason: 'Worker error' }
      });
      throw err;
    }
  }

  private async processWebhook(webhookId: string) {
    const event = await this.prisma.webhookEvent.findUnique({ where: { id: webhookId } });
    if (!event || event.processedAt) return;
    await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findFirst({ where: { gatewayRef: event.gatewayRef } });
      if (!payment) return;
      if (event.eventType === 'payment.succeeded' && payment.status !== 'SUCCESS') {
        await tx.payment.update({ where: { id: payment.id }, data: { status: 'SUCCESS' } });
      } else if (event.eventType === 'payment.failed' && payment.status === 'PROCESSING') {
        await tx.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } });
      }
      await tx.webhookEvent.update({ where: { id: webhookId }, data: { processedAt: new Date(), paymentId: payment.id } });
    });
  }
}
