import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { CircuitBreakerService } from './circuit-breaker.service';
import { PaymentStatus } from '@prisma/client';

export class GatewayTimeoutError extends Error {}

@Injectable()
export class GatewayService {
  private readonly logger = new Logger(GatewayService.name);
  constructor(private readonly breaker: CircuitBreakerService) {}

  async charge(input: { paymentId: string; amount: number; currency: string }) {
    if (!this.breaker.canAttempt()) {
      throw new Error('Circuit breaker open');
    }
    const min = Number(process.env.GATEWAY_MIN_DELAY_MS ?? 100);
    const max = Number(process.env.GATEWAY_MAX_DELAY_MS ?? 1200);
    const timeoutMs = Number(process.env.GATEWAY_TIMEOUT_MS ?? 800);
    const successRate = Number(process.env.GATEWAY_SUCCESS_RATE ?? 0.7);
    const delay = min + Math.floor(Math.random() * Math.max(1, max - min));
    const willTimeout = delay > timeoutMs && Math.random() < 0.5;
    await new Promise((resolve) => setTimeout(resolve, delay));
    if (willTimeout) {
      this.breaker.recordFailure();
      throw new GatewayTimeoutError('Gateway timeout');
    }
    const success = Math.random() < successRate;
    if (success) this.breaker.recordSuccess();
    else this.breaker.recordFailure();
    this.logger.log({ msg: 'gateway_charge', paymentId: input.paymentId, delay, success, breaker: this.breaker.snapshot() });
    const status: PaymentStatus = success ? 'SUCCESS' : 'FAILED';
    return {
      gatewayRef: `gw_${randomUUID()}`,
      status,
      processedAt: new Date().toISOString()
    };
  }
}
