import { Body, Controller, Headers, Post } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { WebhookService } from './webhook.service';

@ApiTags('webhooks')
@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly service: WebhookService) {}

  @Post('gateway')
  @ApiHeader({ name: 'X-Webhook-Id', required: true })
  receive(@Body() body: any, @Headers('x-webhook-id') webhookId?: string) {
    return this.service.enqueueWebhook(body, webhookId);
  }
}
