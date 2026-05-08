import { Module } from '@nestjs/common';
import { CircuitBreakerService } from './circuit-breaker.service';
import { GatewayService } from './gateway.service';

@Module({
  providers: [GatewayService, CircuitBreakerService],
  exports: [GatewayService]
})
export class GatewayModule {}
