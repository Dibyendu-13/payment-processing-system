import { Injectable } from '@nestjs/common';

type BreakerState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

@Injectable()
export class CircuitBreakerService {
  private state: BreakerState = 'CLOSED';
  private failures = 0;
  private openedAt = 0;

  canAttempt(): boolean {
    if (this.state === 'OPEN') {
      const cooldownMs = Number(process.env.CIRCUIT_BREAKER_COOLDOWN_MS ?? 10_000);
      if (Date.now() - this.openedAt >= cooldownMs) {
        this.state = 'HALF_OPEN';
        return true;
      }
      return false;
    }
    return true;
  }

  recordSuccess() {
    this.state = 'CLOSED';
    this.failures = 0;
  }

  recordFailure() {
    this.failures += 1;
    const threshold = Number(process.env.CIRCUIT_BREAKER_FAILURE_THRESHOLD ?? 5);
    if (this.failures >= threshold) {
      this.state = 'OPEN';
      this.openedAt = Date.now();
    }
  }

  snapshot() {
    return { state: this.state, failures: this.failures };
  }
}
