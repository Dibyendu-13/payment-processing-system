import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from './modules/common/prisma.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { GatewayModule } from './modules/gateway/gateway.module';
import { WebhooksModule } from './modules/webhooks/webhooks.module';
import { QueuesModule } from './modules/queues/queues.module';
import { WorkersModule } from './modules/workers/workers.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    PrismaModule,
    QueuesModule,
    GatewayModule,
    PaymentsModule,
    WebhooksModule,
    WorkersModule
  ]
})
export class AppModule {}
