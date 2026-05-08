import { PrismaService } from '../../src/modules/common/prisma.service';
import { GatewayService } from '../../src/modules/gateway/gateway.service';
import { CircuitBreakerService } from '../../src/modules/gateway/circuit-breaker.service';
import { PaymentsService } from '../../src/modules/payments/payments.service';
import { QueueService } from '../../src/modules/queues/queue.service';
import { RedisService } from '../../src/modules/common/redis.service';
import { WorkerHostService } from '../../src/modules/workers/worker-host.service';
import { createPrismaClient, requireIntegrationEnv, resetDatabase } from './helpers';

describe('Webhook integration', () => {
  const prisma = createPrismaClient() as PrismaService;
  const redis = new RedisService();
  const queueService = new QueueService(redis);
  const breaker = new CircuitBreakerService();
  const gateway = new GatewayService(breaker);
  const payments = new PaymentsService(prisma, queueService);
  const worker = new WorkerHostService(queueService as any, prisma, gateway, payments);

  beforeAll(async () => {
    requireIntegrationEnv();
    await prisma.$connect();
    await redis.client.flushdb();
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await redis.onModuleDestroy();
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  it('ignores duplicate webhook deliveries', async () => {
    const payment = await prisma.payment.create({
      data: {
        merchantId: 'merchant-4',
        idempotencyKey: 'idem-4',
        amount: 700,
        currency: 'INR',
        status: 'PROCESSING',
        requestHash: 'hash',
        gatewayRef: 'gw-dup'
      }
    });
    await prisma.webhookEvent.create({
      data: {
        id: 'wh-1',
        gatewayRef: payment.gatewayRef as string,
        eventType: 'payment.succeeded',
        rawPayload: { gatewayRef: payment.gatewayRef, eventType: 'payment.succeeded' }
      }
    });
    await (worker as any).processWebhook('wh-1');
    await (worker as any).processWebhook('wh-1');

    const updated = await prisma.payment.findUnique({ where: { id: payment.id } });
    const webhook = await prisma.webhookEvent.findUnique({ where: { id: 'wh-1' } });
    expect(updated?.status).toBe('SUCCESS');
    expect(webhook?.processedAt).toBeTruthy();
  });

  it('reconciles early callback after payment becomes known', async () => {
    await prisma.webhookEvent.create({
      data: {
        id: 'wh-early',
        gatewayRef: 'gw-early',
        eventType: 'payment.succeeded',
        rawPayload: { gatewayRef: 'gw-early', eventType: 'payment.succeeded' }
      }
    });
    const payment = await prisma.payment.create({
      data: {
        merchantId: 'merchant-5',
        idempotencyKey: 'idem-5',
        amount: 800,
        currency: 'INR',
        status: 'PROCESSING',
        requestHash: 'hash',
        gatewayRef: 'gw-early'
      }
    });

    await (worker as any).processWebhook('wh-early');
    const updated = await prisma.payment.findUnique({ where: { id: payment.id } });
    expect(updated?.status).toBe('SUCCESS');
  });
});
