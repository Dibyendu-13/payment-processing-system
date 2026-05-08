import { WorkerHostService } from '../src/modules/workers/worker-host.service';

describe('WorkerHostService', () => {
  it('can be instantiated with dependencies mocked', () => {
    const service = new WorkerHostService(
      { paymentQueue: { name: 'payment-processing' }, webhookQueue: { name: 'webhook-processing' }, connection: {} } as any,
      {} as any,
      { charge: jest.fn() } as any,
      { markProcessing: jest.fn() } as any
    );
    expect(service).toBeTruthy();
  });
});
