import { assertTransition } from '../src/modules/common/state-machine';

describe('state machine', () => {
  it('allows valid transitions', () => {
    expect(() => assertTransition('PENDING', 'PROCESSING')).not.toThrow();
    expect(() => assertTransition('PROCESSING', 'SUCCESS')).not.toThrow();
    expect(() => assertTransition('PROCESSING', 'FAILED')).not.toThrow();
  });
  it('rejects invalid transitions', () => {
    expect(() => assertTransition('SUCCESS', 'FAILED')).toThrow();
    expect(() => assertTransition('SUCCESS', 'PROCESSING')).toThrow();
  });
});
