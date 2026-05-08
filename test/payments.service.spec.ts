import { ConflictException } from '@nestjs/common';
import { PaymentsService } from '../src/modules/payments/payments.service';

describe('PaymentsService', () => {
  it('rejects idempotency key reuse with a different payload', async () => {
    const prisma: any = {
      idempotencyRecord: {
        findUnique: jest.fn().mockResolvedValue({
          requestHash: 'old',
          responseBody: { paymentId: 'p1' }
        })
      }
    };
    const queues: any = { paymentQueue: { add: jest.fn() } };
    const service = new PaymentsService(prisma, queues);

    await expect(
      service.createPayment({ merchantId: 'm1', idempotencyKey: 'k1', amount: 100, currency: 'INR' })
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
