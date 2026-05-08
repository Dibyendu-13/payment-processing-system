import { PrismaClient } from '@prisma/client';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';

export function requireIntegrationEnv() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required for integration tests');
  if (!process.env.REDIS_URL) throw new Error('REDIS_URL is required for integration tests');
}

export function createPrismaClient() {
  return new PrismaClient();
}

export function createRedisConnection() {
  return new IORedis(process.env.REDIS_URL as string, { maxRetriesPerRequest: null });
}

export function createQueues(connection: IORedis) {
  return {
    paymentQueue: new Queue(process.env.PAYMENT_QUEUE_NAME ?? 'payment-processing', { connection }),
    webhookQueue: new Queue(process.env.WEBHOOK_QUEUE_NAME ?? 'webhook-processing', { connection })
  };
}

export async function resetDatabase(prisma: PrismaClient) {
  await prisma.webhookEvent.deleteMany();
  await prisma.idempotencyRecord.deleteMany();
  await prisma.payment.deleteMany();
}
