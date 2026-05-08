import { PaymentStatus } from '@prisma/client';
import { GatewayService } from '../../src/modules/gateway/gateway.service';
import { CircuitBreakerService } from '../../src/modules/gateway/circuit-breaker.service';
import { PaymentsService } from '../../src/modules/payments/payments.service';
import { QueueService } from '../../src/modules/queues/queue.service';
import { RedisService } from '../../src/modules/common/redis.service';
import { PrismaService } from '../../src/modules/common/prisma.service';
import { createPrismaClient, createQueues, requireIntegrationEnv, resetDatabase } from './helpers';

describe('Payments integration', () => {
  const prisma = createPrismaClient() as PrismaService;
  const redis = new RedisService();
  const queueService = new QueueService(redis);
  const breaker = new CircuitBreakerService();
  const gateway = new GatewayService(breaker);
  const payments = new PaymentsService(prisma, queueService);

  beforeAll(async () => {
    requireIntegrationEnv();
    await prisma.$connect();
    await redis.client.flushdb();
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await queueService.paymentQueue.drain();
    await queueService.webhookQueue.drain();
    await prisma.$disconnect();
    await redis.onModuleDestroy();
  });

  beforeEach(async () => {
    await queueService.paymentQueue.drain();
    await queueService.webhookQueue.drain();
    await resetDatabase(prisma);
  });

  it('creates payment once and preserves idempotency under repeated requests', async () => {
    const dto = { merchantId: 'merchant-1', idempotencyKey: 'idem-1', amount: 1250, currency: 'INR' };
    const first = await payments.createPayment(dto);
    const second = await payments.createPayment(dto);

    expect((first as any).paymentId).toEqual((second as any).paymentId);

    const rows = await prisma.payment.findMany({ where: { merchantId: 'merchant-1', idempotencyKey: 'idem-1' } });
    expect(rows).toHaveLength(1);
  });

  it('locks a payment row and only transitions from pending to processing once', async () => {
    const created = await prisma.payment.create({
      data: {
        merchantId: 'merchant-2',
        idempotencyKey: 'idem-2',
        amount: 100,
        currency: 'INR',
        requestHash: 'hash'
      }
    });

    const [first, second] = await Promise.all([
      payments.markProcessing(created.id, 'worker-a'),
      payments.markProcessing(created.id, 'worker-b')
    ]);

    const updated = await prisma.payment.findUnique({ where: { id: created.id } });
    expect([first, second].filter(Boolean)).toHaveLength(1);
    expect(updated?.status).toBe('PROCESSING');
    expect(updated?.attemptCount).toBe(1);
  });

  it('moves a processed payment to a terminal state through the worker path', async () => {
    const payment = await prisma.payment.create({
      data: {
        merchantId: 'merchant-3',
        idempotencyKey: 'idem-3',
        amount: 500,
        currency: 'INR',
        requestHash: 'hash'
      }
    });

    jest.spyOn(gateway, 'charge').mockResolvedValue({
      gatewayRef: 'gw_test_123',
      status: 'SUCCESS' as any,
      processedAt: new Date().toISOString()
    });

    const workerHostModule = await import('../../src/modules/workers/worker-host.service');
    const workerHost = new workerHostModule.WorkerHostService(queueService as any, prisma, gateway, payments);
    await (workerHost as any).processPayment(payment.id);

    const updated = await prisma.payment.findUnique({ where: { id: payment.id } });
    expect(updated?.status).toBe('SUCCESS');
    expect(updated?.gatewayRef).toBe('gw_test_123');
  });
});
