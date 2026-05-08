import { WebhookReconciliationCron } from '../src/modules/workers/webhook-reconciliation.cron';

describe('WebhookReconciliationCron', () => {
  it('can reconcile pending events', async () => {
    const prisma: any = {
      webhookEvent: {
        findMany: jest.fn().mockResolvedValue([])
      },
      payment: {
        updateMany: jest.fn().mockResolvedValue({})
      }
    };
    const cron = new WebhookReconciliationCron(prisma);
    await cron.reconcile();
    expect(prisma.payment.updateMany).toHaveBeenCalled();
  });
});
