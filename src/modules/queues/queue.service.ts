import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { RedisService } from '../common/redis.service';

@Injectable()
export class QueueService {
  constructor(private redis: RedisService) {}
  private _paymentQueue?: Queue;
  private _webhookQueue?: Queue;
  get connection() {
    return this.redis.client;
  }
  get paymentQueue() {
    if (!this._paymentQueue) {
      this._paymentQueue = new Queue(process.env.PAYMENT_QUEUE_NAME ?? 'payment-processing', { connection: this.connection });
    }
    return this._paymentQueue;
  }
  get webhookQueue() {
    if (!this._webhookQueue) {
      this._webhookQueue = new Queue(process.env.WEBHOOK_QUEUE_NAME ?? 'webhook-processing', { connection: this.connection });
    }
    return this._webhookQueue;
  }
}
