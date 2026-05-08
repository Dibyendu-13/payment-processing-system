import { PaymentStatus } from '@prisma/client';

const allowed: Record<PaymentStatus, PaymentStatus[]> = {
  PENDING: ['PROCESSING'],
  PROCESSING: ['SUCCESS', 'FAILED'],
  SUCCESS: [],
  FAILED: ['PROCESSING']
};

export function assertTransition(from: PaymentStatus, to: PaymentStatus) {
  if (!allowed[from].includes(to)) {
    throw new Error(`Invalid payment transition ${from} -> ${to}`);
  }
}
