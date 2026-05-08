import { hashBody } from '../src/modules/common/idempotency';

describe('hashBody', () => {
  it('is deterministic', () => {
    expect(hashBody({ a: 1 })).toBe(hashBody({ a: 1 }));
  });
});
