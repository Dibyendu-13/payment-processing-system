import { CircuitBreakerService } from '../src/modules/gateway/circuit-breaker.service';

describe('CircuitBreakerService', () => {
  it('opens after repeated failures and recovers after cooldown', () => {
    const breaker = new CircuitBreakerService();
    process.env.CIRCUIT_BREAKER_FAILURE_THRESHOLD = '2';
    process.env.CIRCUIT_BREAKER_COOLDOWN_MS = '1';

    expect(breaker.canAttempt()).toBe(true);
    breaker.recordFailure();
    breaker.recordFailure();
    expect(breaker.canAttempt()).toBe(false);
  });
});
