import { Module, OnModuleInit } from '@nestjs/common';
import { GatewayModule } from '../gateway/gateway.module';
import { PaymentsModule } from '../payments/payments.module';
import { QueuesModule } from '../queues/queues.module';
import { WebhookReconciliationCron } from './webhook-reconciliation.cron';
import { WorkerHostService } from './worker-host.service';

@Module({
  imports: [QueuesModule, GatewayModule, PaymentsModule],
  providers: [WorkerHostService, WebhookReconciliationCron]
})
export class WorkersModule implements OnModuleInit {
  constructor(private readonly host: WorkerHostService) {}
  async onModuleInit() {
    await this.host.start();
  }
}
