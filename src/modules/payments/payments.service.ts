import { BadRequestException, Injectable, ConflictException, NotFoundException } from '@nestjs/common';
import { PaymentStatus } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { assertTransition } from '../common/state-machine';
import { hashBody } from '../common/idempotency';
import { QueueService } from '../queues/queue.service';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { Prisma } from '@prisma/client';

type PaymentResponse = { paymentId: string; status: string; amount: number; currency: string };

@Injectable()
export class PaymentsService {
  constructor(private prisma: PrismaService, private queues: QueueService) {}

  async createPayment(dto: CreatePaymentDto, headerKey?: string) {
    const idempotencyKey = headerKey ?? dto.idempotencyKey;
    if (!idempotencyKey) throw new BadRequestException('Idempotency key required');
    const requestHash = hashBody(dto);
    const existing = await this.prisma.idempotencyRecord.findUnique({
      where: { merchantId_idempotencyKey: { merchantId: dto.merchantId, idempotencyKey } }
    });
    if (existing) {
      if (existing.requestHash !== requestHash) throw new ConflictException('Idempotency key reuse with different payload');
      return existing.responseBody;
    }
    const response = (await this.prisma.$transaction(async (tx) => {
      const created = await tx.payment.create({
        data: {
          merchantId: dto.merchantId,
          idempotencyKey,
          amount: dto.amount,
          currency: dto.currency,
          requestHash
        }
      });
      const body: PaymentResponse = { paymentId: created.id, status: created.status, amount: created.amount, currency: created.currency };
      await tx.idempotencyRecord.create({
        data: {
          merchantId: dto.merchantId,
          idempotencyKey,
          requestHash,
          responseBody: body,
          statusCode: 201
        }
      });
      return body;
    }).catch(async (error: unknown) => {
      const e = error as Prisma.PrismaClientKnownRequestError;
      if (e?.code === 'P2002') {
        const existingRecord = await this.prisma.idempotencyRecord.findUnique({
          where: { merchantId_idempotencyKey: { merchantId: dto.merchantId, idempotencyKey } }
        });
        if (existingRecord) {
          if (existingRecord.requestHash !== requestHash) throw new ConflictException('Idempotency key reuse with different payload');
          return existingRecord.responseBody;
        }
        const existingPayment = await this.prisma.payment.findUnique({
          where: { merchantId_idempotencyKey: { merchantId: dto.merchantId, idempotencyKey } }
        });
        if (existingPayment) return { paymentId: existingPayment.id, status: existingPayment.status, amount: existingPayment.amount, currency: existingPayment.currency };
      }
      throw error;
    })) as PaymentResponse;
    await this.queues.paymentQueue.add('process-payment', { paymentId: response.paymentId }, {
      jobId: `payment-${response.paymentId}`,
      attempts: Number(process.env.PAYMENT_RETRY_ATTEMPTS ?? 5),
      backoff: { type: 'exponential', delay: Number(process.env.PAYMENT_RETRY_BASE_DELAY_MS ?? 500) },
      removeOnComplete: true,
      removeOnFail: false
    });
    return response;
  }

  async getPayment(id: string) {
    const payment = await this.prisma.payment.findUnique({ where: { id } });
    if (!payment) throw new NotFoundException('Payment not found');
    return payment;
  }

  async markProcessing(paymentId: string, workerId: string) {
    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.$queryRaw<Array<{ id: string; status: PaymentStatus }>>`
        SELECT id, status FROM "Payment" WHERE id = ${paymentId} FOR UPDATE
      `;
      const row = payment[0];
      if (!row) throw new NotFoundException('Payment not found');
      if (row.status === 'SUCCESS') return null;
      if (row.status === 'PROCESSING') return null;
      if (row.status === 'FAILED' || row.status === 'PENDING') {
        assertTransition(row.status, 'PROCESSING');
        if (row.status === 'FAILED') {
          const payment = await tx.payment.findUnique({ where: { id: paymentId } });
          if (payment && payment.attemptCount >= payment.maxAttempts) return null;
        }
        return tx.payment.update({
          where: { id: paymentId },
          data: { status: 'PROCESSING', lockedAt: new Date(), lockedBy: workerId, attemptCount: { increment: 1 }, version: { increment: 1 } }
        });
      }
      return null;
    });
  }
}
