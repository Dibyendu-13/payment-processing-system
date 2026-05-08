import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/modules/common/prisma.service';
import { RedisService } from '../../src/modules/common/redis.service';
import { QueueService } from '../../src/modules/queues/queue.service';
import { GatewayService } from '../../src/modules/gateway/gateway.service';

describe('HTTP e2e', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let queues: QueueService;

  beforeAll(async () => {
    process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5432/payments?schema=public';
    process.env.REDIS_URL ??= 'redis://localhost:6379';
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule]
    })
      .overrideProvider(GatewayService)
      .useValue({
        charge: jest.fn(async ({ paymentId }: { paymentId: string }) => ({
          gatewayRef: `gw-${paymentId}`,
          status: 'SUCCESS',
          processedAt: new Date().toISOString()
        }))
      })
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    prisma = app.get(PrismaService);
    redis = app.get(RedisService);
    queues = app.get(QueueService);
    await redis.client.flushdb();
    await prisma.webhookEvent.deleteMany();
    await prisma.idempotencyRecord.deleteMany();
    await prisma.payment.deleteMany();
  });

  beforeEach(async () => {
    await queues.paymentQueue.drain();
    await queues.webhookQueue.drain();
    await prisma.webhookEvent.deleteMany();
    await prisma.idempotencyRecord.deleteMany();
    await prisma.payment.deleteMany();
    await redis.client.flushdb();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('creates a payment and resolves it through the worker pipeline', async () => {
    const response = await request(app.getHttpServer())
      .post('/payments')
      .set('Idempotency-Key', 'e2e-pay-1')
      .send({ merchantId: 'merchant-e2e', idempotencyKey: 'e2e-pay-1', amount: 1500, currency: 'INR' })
      .expect(201);

    expect(response.body.paymentId).toBeDefined();

    const paymentId = response.body.paymentId as string;
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
      if (payment?.status === 'SUCCESS') {
        expect(payment.gatewayRef).toBe(`gw-${paymentId}`);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }

    throw new Error('payment did not reach SUCCESS');
  });

  it('returns the same payment for repeated idempotent requests', async () => {
    const first = await request(app.getHttpServer())
      .post('/payments')
      .set('Idempotency-Key', 'e2e-pay-2')
      .send({ merchantId: 'merchant-e2e', idempotencyKey: 'e2e-pay-2', amount: 900, currency: 'INR' })
      .expect(201);

    const second = await request(app.getHttpServer())
      .post('/payments')
      .set('Idempotency-Key', 'e2e-pay-2')
      .send({ merchantId: 'merchant-e2e', idempotencyKey: 'e2e-pay-2', amount: 900, currency: 'INR' })
      .expect(201);

    expect(second.body.paymentId).toBe(first.body.paymentId);
  });

  it('accepts gateway webhooks and reconciles them safely', async () => {
    const payment = await prisma.payment.create({
      data: {
        merchantId: 'merchant-webhook',
        idempotencyKey: 'webhook-key',
        amount: 500,
        currency: 'INR',
        requestHash: 'hash',
        gatewayRef: 'gw-webhook-1',
        status: 'PROCESSING'
      }
    });

    await request(app.getHttpServer())
      .post('/webhooks/gateway')
      .set('X-Webhook-Id', 'wh-e2e-1')
      .send({ gatewayRef: payment.gatewayRef, eventType: 'payment.succeeded' })
      .expect(201);

    const deadline = Date.now() + 5_000;
    while (Date.now() < deadline) {
      const current = await prisma.payment.findUnique({ where: { id: payment.id } });
      if (current?.status === 'SUCCESS') {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    throw new Error('webhook did not reconcile to SUCCESS');
  });
});
